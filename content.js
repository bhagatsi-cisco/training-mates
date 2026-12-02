// Static content rendered onto laptop screens, the big screens and the insights feed.

export const PY_API = `from fastapi import FastAPI, HTTPException, Depends
from sqlalchemy.orm import Session
from .models import Device
from .schemas import DeviceCreate, DeviceOut

app = FastAPI(title="Device Management API")

@app.get("/devices", response_model=list[DeviceOut])
async def list_devices(db: Session = Depends(get_db)):
    return db.query(Device).all()

@app.post("/devices", status_code=201)
async def create_device(payload: DeviceCreate, db: Session = Depends(get_db)):
    # validate unique hostname before insert
    if db.query(Device).filter_by(hostname=payload.hostname).first():
        raise HTTPException(409, "Device already exists")
    device = Device(**payload.model_dump())
    db.add(device)
    db.commit()
    return device

@app.get("/devices/{device_id}")
async def get_device(device_id: int, db: Session = Depends(get_db)):
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(404, "Device not found")
    return device
`.split('\n');

export const TS_REACT = `import { useEffect, useState } from "react";
import { fetchDevices, Device } from "../api/devices";

export function DeviceTable({ site }: { site: string }) {
  const [rows, setRows] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDevices(site)
      .then(setRows)
      .finally(() => setLoading(false));
  }, [site]);

  if (loading) return <Spinner label="Loading devices" />;

  return (
    <DataGrid
      rows={rows}
      columns={["hostname", "ip", "status", "uptime"]}
      onRowClick={(d) => navigate(\`/devices/\${d.id}\`)}
      aria-label="Network devices"
    />
  );
}
`.split('\n');

export const PY_ML = `import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import f1_score

df = pd.read_parquet("s3://telemetry/latency.parquet")
df = df.dropna(subset=["latency_ms", "packet_loss"])
X = df[["latency_ms", "packet_loss", "cpu", "mem"]]
y = df["incident"]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)

model = GradientBoostingClassifier(n_estimators=300, max_depth=4)
model.fit(X_train, y_train)

preds = model.predict(X_test)
print(f"F1 score: {f1_score(y_test, preds):.3f}")
mlflow.log_metric("f1", f1_score(y_test, preds))
`.split('\n');

export const YAML_CI = `name: ci-pipeline
on:
  push:
    branches: [ main ]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r requirements.txt
      - run: pytest --cov=app --cov-fail-under=85
  deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - run: docker build -t registry/netpulse:\${{ github.sha }} .
      - run: kubectl rollout restart deploy/netpulse-api
`.split('\n');

export const AGENT = `from openai import OpenAI
from tools import search_docs, run_tests, open_pr

client = OpenAI()
TOOLS = [search_docs.schema, run_tests.schema, open_pr.schema]

def run_agent(task: str, max_steps: int = 8):
    messages = [{"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": task}]
    for step in range(max_steps):
        reply = client.chat.completions.create(
            model="gpt-4o", messages=messages, tools=TOOLS
        ).choices[0].message
        if not reply.tool_calls:
            return reply.content
        for call in reply.tool_calls:
            result = dispatch(call.function.name, call.function.arguments)
            messages.append({"role": "tool", "content": result})
    raise RuntimeError("Agent exceeded step budget")
`.split('\n');

export const TERMINAL = `$ pytest -q tests/
collected 248 items
tests/test_devices.py ................  [ 32%]
tests/test_auth.py ..........           [ 58%]
tests/test_events.py ............       [ 87%]
tests/test_health.py ....               [100%]
====== 248 passed in 3.41s ======
$ git add -A && git commit -m "feat: device search"
[feature/search 9f3c1e2] feat: device search
 4 files changed, 128 insertions(+)
$ git push origin feature/search
remote: Create PR -> github.com/nexus/netpulse/pull/482
$ docker compose up -d
 Container netpulse-db   Started
 Container netpulse-api  Started
$ curl -s localhost:8000/health
{"status":"ok","uptime":"00:12:44"}
WARN  2 deprecated packages found
$ npm run lint -- --fix
Success: 0 problems
`.split('\n');

export const SLIDES = [
  {
    kicker: 'MODULE 05',
    title: 'AI-Assisted Software Engineering',
    bullets: ['Prompt patterns for production code', 'Copilot-driven test generation', 'Review AI output like a senior engineer', 'Guardrails: security, licensing, privacy'],
  },
  {
    kicker: 'ARCHITECTURE',
    title: 'Designing Scalable Microservices',
    bullets: ['Domain-driven service boundaries', 'Async I/O with FastAPI + asyncio', 'Event-driven integration (Kafka)', 'Observability: logs, metrics, traces'],
  },
  {
    kicker: 'LAB 04',
    title: 'Agentic AI: Tools, Memory & Planning',
    bullets: ['ReAct loop: reason, act, observe', 'Function calling with typed schemas', 'Evaluate agents with golden datasets', 'Human-in-the-loop approvals'],
  },
  {
    kicker: 'QUALITY',
    title: 'Shift-Left Testing & CI/CD',
    bullets: ['Pytest fixtures & contract tests', 'Coverage gates in GitHub Actions', 'Blue/green deploys on Kubernetes', 'Automated rollback on SLO breach'],
  },
];

export const FEED = [
  ['Copilot', 'Generated 14 pytest cases for POST /devices in Pod Alpha', '#22d3ee'],
  ['Pod Beta', 'Merged PR #482 — accessible DataGrid component', '#a855f7'],
  ['Copilot', 'Detected N+1 query in orders_repo.py and proposed eager loading', '#22d3ee'],
  ['Pod Delta', 'Pipeline main is green — deployed to staging in 2m 14s', '#f59e0b'],
  ['Pod Gamma', 'Model v3 F1 score improved 0.912 → 0.934', '#10b981'],
  ['Copilot', 'Refactored 3 classes to follow SRP in Pod Omega', '#22d3ee'],
  ['Instructor', 'Lab 4 unlocked: Agentic workflows with tool calling', '#f472b6'],
  ['Pod Omega', 'Agent completed 5/5 tool calls — eval score 96%', '#06b6d4'],
  ['Copilot', 'Security scan: 0 critical, fixed 2 injection risks (OWASP A03)', '#22d3ee'],
  ['Pod Alpha', 'Coverage 91.6% — 248 tests passing', '#3b82f6'],
  ['Copilot', 'Explained a race condition in asyncio task group to Pod Beta', '#22d3ee'],
  ['Pod Delta', 'Helm chart lint passed — 0 warnings', '#f59e0b'],
];
