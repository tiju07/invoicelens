# Deploying to one VM

Production is the same compose stack, with `docker-compose.prod.yml` layered on top:

- The images are built in CI, scanned with Trivy and pulled from GHCR.
- Files go to a real S3 bucket.
- Caddy fetches a Let's Encrypt certificate for your domain.
- Postgres is dumped to the bucket every 24 hours.
- SeaweedFS and MLflow do not run in production.

Nothing in this repo creates cloud resources. You create each one below, and
[Tear down](#tear-down) removes each one.

## What you need

| Resource | Notes |
| --- | --- |
| A Linux VM with Docker Engine + Compose v2, ports 80 and 443 open | Measured idle use of the production services: about 0.75 GiB RAM. Page rendering and OCR need more; that peak was not measured, so leave headroom. |
| A domain with an A/AAAA record pointing at the VM | Caddy needs it before the first start to get a certificate |
| An S3 bucket (AWS S3, Cloudflare R2 or any S3-compatible store) | Holds uploads, page images, exports and database backups |
| API keys for the backends you enable | See `.env.example` |

Check each provider's current price before you create anything. This guide does not estimate it.

## 1. Bucket (AWS CLI example, region ap-south-1)

```bash
B=invoicelens-prod-<random>
aws s3api create-bucket --bucket $B --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-public-access-block --bucket $B --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
# Keep 30 days of database dumps
aws s3api put-bucket-lifecycle-configuration --bucket $B --lifecycle-configuration \
  '{"Rules":[{"ID":"expire-backups","Status":"Enabled","Filter":{"Prefix":"backups/"},"Expiration":{"Days":30}}]}'
```

Create an IAM user for the app with access to this bucket only:

```json
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::<bucket>"},
  {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
   "Resource": "arn:aws:s3:::<bucket>/*"}
]}
```

## 2. The VM

```bash
ssh deploy@<vm> 'mkdir -p invoicelens'
scp .env.example deploy@<vm>:invoicelens/.env   # then edit it on the VM
```

In `invoicelens/.env` on the VM, set at least:

- `SITE_ADDRESS`: the bare domain (`invoicelens.example.com`), not a URL
- `POSTGRES_PASSWORD`: a long random string, e.g. `openssl rand -hex 24`
- `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. Also `S3_ENDPOINT` if you use R2
  or another store; leave it empty for AWS.
- `DEFAULT_BACKEND` and that backend's keys. Keep `DAILY_BUDGET_USD` low for a public demo.
- `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD` for the first owner account

The file stays on the VM. Keep it readable by the deploy user only: `chmod 600 .env`.

## 3. GitHub settings

Under **Settings → Environments**, create a `production` environment. Add yourself as a required
reviewer, so a tag waits for your approval before it touches the VM.

- **Variables:** `DEPLOY_HOST` (the VM's address), `DEPLOY_USER`, `SITE_URL`
  (`https://invoicelens.example.com`, baked into the web build for links and the sitemap), and
  optionally `PRODUCT_NAME`.
- **Secrets:** `DEPLOY_SSH_KEY`, the private key of a key pair used only for deploys, and
  `DEPLOY_KNOWN_HOSTS`, the output of `ssh-keyscan <vm>`, checked against the VM's real
  fingerprint.

## 4. Release

```bash
git tag v2.0.0 && git push origin v2.0.0
```

`.github/workflows/deploy.yml` then:

1. Builds both images.
2. Fails if Trivy finds a HIGH or CRITICAL vulnerability that has a fix.
3. Pushes the images to `ghcr.io/<owner>/invoicelens-{api,web}:v2.0.0`.
4. After approval, copies the compose files to the VM, records the tag in `release.env`, pulls,
   runs migrations and restarts with `--wait`.

On the first release, create the owner account:

```bash
ssh deploy@<vm>
cd invoicelens
alias dc='docker compose --env-file .env --env-file release.env -f docker-compose.yml -f docker-compose.prod.yml'
dc exec api python -m scripts.seed
```

**Roll back.** Re-run the deploy workflow of the previous tag from the Actions tab. First check
the newer release's migrations. If one dropped or renamed a column, the older code will not run
on that schema. In that case, also restore the backup taken before the release.

## Backups and restore

The `backup` service writes `backups/invoicelens-<UTC time>.sql.gz` when it starts and every
24 hours after. Check it with `dc logs backup`.

To restore (this replaces the current data):

```bash
dc stop api worker
# The backup container has the AWS CLI and the bucket credentials (add --endpoint-url for R2).
dc run --rm -T --no-deps --entrypoint aws backup s3 cp s3://<bucket>/backups/<file>.sql.gz - | gunzip \
  | dc exec -T postgres sh -c 'dropdb -U invoicelens --force invoicelens && createdb -U invoicelens invoicelens && psql -q -U invoicelens invoicelens'
dc start api worker
```

## Observability

Traces go to Jaeger, bound to the VM's localhost. Reach it through a tunnel:
`ssh -L 16686:localhost:16686 deploy@<vm>`, then open http://localhost:16686. Caddy returns 404
for `/api/metrics` from outside.

## Tear down

Each step deletes data permanently. Run only the ones you mean.

```bash
make destroy DEPLOY_TARGET=deploy@<vm>      # containers, volumes (database, Redis, certificates), images
aws s3 rm s3://<bucket> --recursive && aws s3api delete-bucket --bucket <bucket>
aws iam delete-access-key --user-name <app-user> --access-key-id <id>   # then delete the user
# Delete the VM and the DNS record in your provider's console or CLI.
# The fine-tuned model endpoint, if deployed:
modal app stop invoicelens-vllm
modal volume delete invoicelens-models    # and invoicelens-data, huggingface-cache
```
