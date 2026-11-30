/* How the full system is designed, as an inline SVG in Foundry style: hairline boxes, mono
 * labels, one accent for the request path. Two layouts: wide for tablets and desktops, a vertical
 * one for phones so the text stays readable. Colours come from tokens, so both themes work. */

type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  accent?: boolean;
};

function Node({ x, y, w, h, title, sub, accent }: Box) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        fill="var(--surface)"
        stroke={accent ? "var(--accent)" : "var(--line-strong)"}
        strokeWidth={accent ? 1.5 : 1}
      />
      <text
        x={x + 14}
        y={y + (sub ? 24 : h / 2 + 5)}
        fill="var(--fg)"
        fontSize={14}
        fontWeight={500}
      >
        {title}
      </text>
      {sub ? (
        <text
          x={x + 14}
          y={y + 44}
          fill="var(--fg-muted)"
          fontSize={11.5}
          fontFamily="var(--font-mono)"
        >
          {sub}
        </text>
      ) : null}
    </g>
  );
}

function Arrow({ d, accent }: { d: string; accent?: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={accent ? "var(--accent)" : "var(--fg-faint)"}
      strokeWidth={1.25}
      markerEnd={accent ? "url(#arrow-accent)" : "url(#arrow)"}
    />
  );
}

function Markers() {
  return (
    <defs>
      <marker
        id="arrow"
        viewBox="0 0 8 8"
        refX="7"
        refY="4"
        markerWidth="7"
        markerHeight="7"
        orient="auto"
      >
        <path d="M0 0L8 4L0 8z" fill="var(--fg-faint)" />
      </marker>
      <marker
        id="arrow-accent"
        viewBox="0 0 8 8"
        refX="7"
        refY="4"
        markerWidth="7"
        markerHeight="7"
        orient="auto"
      >
        <path d="M0 0L8 4L0 8z" fill="var(--accent)" />
      </marker>
    </defs>
  );
}

const STEPS = ["render", "extract", "QR", "validate", "repair once", "score", "route"];

function Wide() {
  return (
    <svg
      viewBox="0 0 1000 412"
      className="hidden h-auto w-full md:block"
      role="img"
      aria-labelledby="arch-title arch-desc"
    >
      <title id="arch-title">InvoiceLens architecture</title>
      <desc id="arch-desc">
        The browser talks to a FastAPI service behind Caddy. Uploads are stored in object storage
        and queued in Redis. A worker renders pages, asks a model backend for a draft, reads the
        e-invoice QR code, validates, repairs once, scores and routes the invoice. Results are
        stored in Postgres. Approved corrections are exported as training data for the fine-tuned
        model.
      </desc>
      <Markers />
      <Node x={20} y={40} w={170} h={64} title="Browser" sub="Next.js review UI" />
      <Node x={250} y={40} w={170} h={64} title="API" sub="FastAPI behind Caddy" accent />
      <Node x={480} y={40} w={170} h={64} title="Queue" sub="Redis + arq" />
      <Node x={250} y={170} w={170} h={64} title="Postgres" sub="documents, reviews" />
      <Node x={20} y={170} w={170} h={64} title="Object storage" sub="SeaweedFS (S3)" />

      <rect
        x={480}
        y={150}
        width={500}
        height={110}
        rx={10}
        fill="var(--bg-subtle)"
        stroke="var(--line)"
      />
      <text
        x={496}
        y={174}
        fill="var(--fg-muted)"
        fontSize={11.5}
        fontFamily="var(--font-mono)"
        letterSpacing="0.08em"
      >
        WORKER PIPELINE
      </text>
      {STEPS.map((s, i) => (
        <g key={s}>
          <rect
            x={496 + i * 68}
            y={192}
            width={60}
            height={46}
            rx={6}
            fill="var(--surface)"
            stroke="var(--line-strong)"
          />
          <text x={526 + i * 68} y={219} textAnchor="middle" fill="var(--fg)" fontSize={11}>
            {s}
          </text>
        </g>
      ))}

      <Node
        x={480}
        y={310}
        w={240}
        h={64}
        title="Model backends"
        sub="Claude, Azure OpenAI, OCR+LLM"
        accent
      />
      <Node x={740} y={310} w={240} h={64} title="Fine-tuned VLM" sub="Qwen3.5-2B LoRA on vLLM" />
      <Node
        x={20}
        y={310}
        w={400}
        h={64}
        title="Training loop"
        sub="approved corrections to dataset to fine-tune"
      />

      <Arrow d="M190 72H244" accent />
      <Arrow d="M420 72H474" accent />
      <Arrow d="M565 104V144" accent />
      <Arrow d="M335 104V164" />
      <Arrow d="M250 202H196" />
      <Arrow d="M600 260V304" accent />
      <Arrow d="M860 260V304" />
      <Arrow d="M480 205H426" />
      <Arrow d="M335 234V304" />
      {/* Runs under Model backends rather than through it. */}
      <Arrow d="M220 374V400H860V380" />
    </svg>
  );
}

function Tall() {
  const rows: Box[] = [
    { x: 20, y: 16, w: 320, h: 58, title: "Browser", sub: "Next.js review UI" },
    { x: 20, y: 104, w: 320, h: 58, title: "API", sub: "FastAPI behind Caddy", accent: true },
    { x: 20, y: 192, w: 150, h: 58, title: "Queue", sub: "Redis + arq" },
    { x: 190, y: 192, w: 150, h: 58, title: "Postgres", sub: "SeaweedFS files" },
  ];
  return (
    <svg
      viewBox="0 0 360 600"
      className="h-auto w-full md:hidden"
      role="img"
      aria-labelledby="arch-title-m"
    >
      <title id="arch-title-m">InvoiceLens architecture</title>
      <Markers />
      {rows.map((r) => (
        <Node key={r.title} {...r} />
      ))}
      <Arrow d="M180 74V98" accent />
      <Arrow d="M95 162V186" accent />
      <Arrow d="M265 162V186" />
      <rect
        x={20}
        y={280}
        width={320}
        height={176}
        rx={10}
        fill="var(--bg-subtle)"
        stroke="var(--line)"
      />
      <text
        x={36}
        y={302}
        fill="var(--fg-muted)"
        fontSize={11.5}
        fontFamily="var(--font-mono)"
        letterSpacing="0.08em"
      >
        WORKER PIPELINE
      </text>
      {STEPS.map((s, i) => (
        <g key={s}>
          <rect
            x={36 + (i % 4) * 74}
            y={316 + Math.floor(i / 4) * 60}
            width={66}
            height={46}
            rx={6}
            fill="var(--surface)"
            stroke="var(--line-strong)"
          />
          <text
            x={69 + (i % 4) * 74}
            y={343 + Math.floor(i / 4) * 60}
            textAnchor="middle"
            fill="var(--fg)"
            fontSize={11}
          >
            {s}
          </text>
        </g>
      ))}
      <Arrow d="M95 250V274" accent />
      <Node
        x={20}
        y={486}
        w={320}
        h={58}
        title="Model backends"
        sub="Claude, Azure, OCR+LLM, fine-tuned VLM"
        accent
      />
      <Arrow d="M180 456V480" accent />
      <text x={20} y={580} fill="var(--fg-muted)" fontSize={12}>
        Approved corrections feed the training loop.
      </text>
    </svg>
  );
}

export function ArchitectureDiagram() {
  return (
    <figure className="border-line bg-bg rounded-lg border p-4 sm:p-6">
      <Wide />
      <Tall />
      <figcaption className="text-fg-muted mt-4 text-sm">
        How the full system is designed. The public demo on this site runs none of it: it replays
        recorded pipeline runs in your browser.
      </figcaption>
    </figure>
  );
}
