// Baixa o binário standalone do yt-dlp (PyInstaller, sem depender de Python
// no sistema) dos releases oficiais no GitHub e salva em bin/yt-dlp.
//
// Por que não youtube-dl-exec? O preinstall dele exige Python 3.11+ e o
// build do Render não tem — o npm install abortava e o deploy falhava.
// O yt-dlp_linux já embute o interpretador, então roda em qualquer Linux.
//
// Roda no postinstall. Se o download falhar, o install falha junto com
// mensagem clara (melhor que subir um bot sem música). Para pular em dev
// local com yt-dlp já no PATH: YT_DLP_SKIP_DOWNLOAD=1 npm install
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');

const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const MIN_SIZE_BYTES = 1024 * 1024; // binário real tem dezenas de MB

function assetForPlatform(platform = process.platform, arch = process.arch) {
  if (platform === 'linux' && arch === 'x64') return 'yt-dlp_linux';
  if (platform === 'linux' && arch === 'arm64') return 'yt-dlp_linux_aarch64';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'win32') return 'yt-dlp.exe';
  return null;
}

function destinationFor(platform = process.platform) {
  const name = platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  return path.join(__dirname, '..', 'bin', name);
}

function get(url, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'aru-the-dark-cat-bot postinstall' } }, response => {
      const { statusCode, headers } = response;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.resume();
        if (redirectsLeft <= 0) return reject(new Error(`Muitos redirects baixando ${url}`));
        return resolve(get(new URL(headers.location, url).toString(), redirectsLeft - 1));
      }
      if (statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${statusCode} baixando ${url}`));
      }
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    });
    request.setTimeout(120_000, () => request.destroy(new Error(`Timeout baixando ${url}`)));
    request.on('error', reject);
  });
}

async function withRetries(label, fn, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      console.warn(`[yt-dlp] ${label}: tentativa ${attempt}/${attempts} falhou (${error.message})`);
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    }
  }
  throw lastError;
}

// SHA2-256SUMS do release: "<hash>  <arquivo>" por linha.
function expectedHash(sumsText, asset) {
  for (const line of sumsText.split('\n')) {
    const [hash, name] = line.trim().split(/\s+/);
    if (name === asset && /^[a-f0-9]{64}$/i.test(hash)) return hash.toLowerCase();
  }
  return null;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function main() {
  if (process.env.YT_DLP_SKIP_DOWNLOAD === '1') {
    console.log('[yt-dlp] YT_DLP_SKIP_DOWNLOAD=1: pulando download (usando yt-dlp do PATH ou YT_DLP_PATH).');
    return;
  }
  const asset = assetForPlatform();
  if (!asset) {
    console.warn(`[yt-dlp] Sem binário standalone para ${process.platform}/${process.arch}; instale o yt-dlp manualmente e garanta que esteja no PATH.`);
    return;
  }
  const destination = destinationFor();

  const sumsText = (await withRetries('baixar SHA2-256SUMS', () => get(`${RELEASE_BASE}/SHA2-256SUMS`))).toString('utf8');
  const hash = expectedHash(sumsText, asset);
  if (!hash) throw new Error(`SHA2-256SUMS do release não traz o hash de ${asset}`);

  if (fs.existsSync(destination)) {
    const current = fs.readFileSync(destination);
    if (current.length >= MIN_SIZE_BYTES && sha256(current) === hash) {
      console.log(`[yt-dlp] bin/${path.basename(destination)} já está atualizado (hash confere), nada a baixar.`);
      return;
    }
  }

  const binary = await withRetries(`baixar ${asset}`, () => get(`${RELEASE_BASE}/${asset}`));
  if (binary.length < MIN_SIZE_BYTES) {
    throw new Error(`Download de ${asset} veio pequeno demais (${binary.length} bytes); abortando.`);
  }
  const actual = sha256(binary);
  if (actual !== hash) {
    throw new Error(`Hash de ${asset} não confere (esperado ${hash}, veio ${actual}); abortando sem salvar.`);
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temp = `${destination}.tmp`;
  fs.writeFileSync(temp, binary);
  fs.chmodSync(temp, 0o755);
  fs.renameSync(temp, destination);
  console.log(`[yt-dlp] ${asset} salvo em bin/${path.basename(destination)} (${(binary.length / 1024 / 1024).toFixed(1)} MB, hash verificado).`);
}

if (require.main === module) {
  main().catch(error => {
    console.error(`[yt-dlp] Falha ao baixar o binário standalone: ${error.message}`);
    console.error('[yt-dlp] Sem ele o /play não funciona. Verifique a rede e rode "npm install" de novo, ou defina YT_DLP_PATH para um yt-dlp existente.');
    process.exit(1);
  });
}

module.exports = { assetForPlatform, destinationFor, expectedHash, sha256 };
