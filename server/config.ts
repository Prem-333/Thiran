import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  dbPath: string;
  uploadDir: string;
  sessionSecret: string;
  nodeEnv: string;
}

function loadEnvFileIfPresent(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function loadConfig(cwd = process.cwd()): AppConfig {
  loadEnvFileIfPresent(path.join(cwd, '.env'));
  loadEnvFileIfPresent(path.join(cwd, '.env.local'));

  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const port = Number(process.env.PORT ?? '3001');
  const dbPath = path.resolve(cwd, process.env.DB_PATH ?? './data/festpilot.sqlite');
  const uploadDir = path.resolve(cwd, process.env.UPLOAD_DIR ?? './uploads');
  const envSecret = process.env.SESSION_SECRET?.trim();

  if (nodeEnv === 'production' && (!envSecret || envSecret.length < 16)) {
    throw new Error('SESSION_SECRET (at least 16 characters) is required in production.');
  }

  const sessionSecret = envSecret || 'festpilot-dev-local-session-secret-do-not-use-in-prod';

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    dbPath,
    uploadDir,
    sessionSecret,
    nodeEnv,
  };
}

