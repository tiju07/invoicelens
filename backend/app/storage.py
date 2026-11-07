"""S3-compatible object storage (SeaweedFS locally, AWS S3 in the cloud)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

import aioboto3
from botocore.exceptions import ClientError

from app.config import get_settings

if TYPE_CHECKING:  # stub packages are dev-only
    from types_aiobotocore_s3 import S3Client
    from types_aiobotocore_s3.type_defs import ObjectIdentifierTypeDef


@asynccontextmanager
async def s3() -> AsyncIterator[S3Client]:
    s = get_settings()
    session = aioboto3.Session()
    async with session.client(
        "s3",
        endpoint_url=s.s3_endpoint,
        region_name=s.s3_region,
        aws_access_key_id=s.s3_access_key.get_secret_value() if s.s3_access_key else None,
        aws_secret_access_key=s.s3_secret_key.get_secret_value() if s.s3_secret_key else None,
    ) as client:
        yield client


async def ensure_bucket() -> None:
    async with s3() as c:
        try:
            await c.head_bucket(Bucket=get_settings().s3_bucket)
        except ClientError:
            await c.create_bucket(Bucket=get_settings().s3_bucket)


async def put(key: str, data: bytes, content_type: str) -> None:
    async with s3() as c:
        await c.put_object(
            Bucket=get_settings().s3_bucket, Key=key, Body=data, ContentType=content_type
        )


async def get(key: str) -> bytes:
    async with s3() as c:
        obj = await c.get_object(Bucket=get_settings().s3_bucket, Key=key)
        async with obj["Body"] as body:
            data: bytes = await body.read()
            return data


async def delete_prefix(prefix: str) -> None:
    bucket = get_settings().s3_bucket
    async with s3() as c:
        paginator = c.get_paginator("list_objects_v2")
        async for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
            keys: list[ObjectIdentifierTypeDef] = [
                {"Key": o["Key"]} for o in page.get("Contents", []) if "Key" in o
            ]
            if keys:
                await c.delete_objects(Bucket=bucket, Delete={"Objects": keys})
