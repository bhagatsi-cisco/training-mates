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
      - run: npm ci && npm test && npm run build
      - run: echo "Example deployment step"
`.split('\n');

export const AGENT = `# Example workflow. No external AI service is connected.
from dataclasses import dataclass

@dataclass
class WorkItem:
  title: str
  owner: str
  status: str

def review_work(items: list[WorkItem]) -> list[WorkItem]:
  return [item for item in items if item.status != "done"]

def next_action(item: WorkItem) -> str:
  if item.status == "blocked":
    return "request help"
  if item.status == "todo":
    return "start task"
  return "continue work"

print("Example workflow ready")
`.split('\n');

export const TERMINAL = `$ npm test
Example output only
$ npm run build
Example build command
$ npm run lint
Example quality check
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
