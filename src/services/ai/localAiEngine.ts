import type {
  Category,
  LocalAiModelInfo,
  LocalAiRuntimeStatus,
  ReceiptAiOutput,
  ScanMode,
} from '@/types/models';
import { getOcrEngineInfo } from './ocrEngine';
import { parseAndValidateAiJson } from './receiptSchemas';

interface ExecutorchLLMConfig {
  readonly modelPath: string | readonly string[];
  readonly tokenizerPath: string;
  readonly tokenizerConfigPath: string;
}

interface ExecutorchLLMGroup {
  readonly DEFAULT?: ExecutorchLLMConfig;
  readonly XNNPACK_8DA4W?: ExecutorchLLMConfig;
  readonly XNNPACK_8DA8W?: ExecutorchLLMConfig;
  readonly XNNPACK_SPINQUANT?: ExecutorchLLMConfig;
}

interface ExecutorchModule {
  download?: (
    source: unknown,
    options?: { onProgress?: (progress: number) => void; signal?: AbortSignal }
  ) => Promise<unknown>;
  getResourceCachePath?: (source: string) => string;
  createLLMChatSession?: (
    config: unknown,
    options?: Record<string, unknown>
  ) => Promise<{
    sendMessage: (
      prompt: string,
      onToken?: (token: string) => void
    ) => Promise<{ messages: { role: string; content: string }[] }>;
    dispose: () => void;
  }>;
  models?: {
    llm?: Record<string, ExecutorchLLMGroup | ExecutorchLLMConfig>;
  };
}

function isUnsupportedHostRuntime(): boolean {
  try {
    // Jest / Node environment
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
      return true;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      Platform?: { OS?: string };
      TurboModuleRegistry?: { get?: (name: string) => unknown };
    };
    if (rn.Platform?.OS === 'web') return true;

    // Check Expo Go (`storeClient`) before touching native TurboModules
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const constantsMod = require('expo-constants') as {
        default?: { executionEnvironment?: string };
        executionEnvironment?: string;
      };
      const execEnv =
        constantsMod.default?.executionEnvironment ?? constantsMod.executionEnvironment;
      if (execEnv === 'storeClient') return true;
    } catch {
      // ignore if expo-constants unavailable
    }

    // Verify native dependency is linked in this binary before evaluating ExecuTorch
    if (rn.TurboModuleRegistry?.get) {
      const blobModule = rn.TurboModuleRegistry.get('ReactNativeBlobUtil');
      if (!blobModule) return true;
    }

    return false;
  } catch {
    return true;
  }
}

let cachedExecutorch: ExecutorchModule | null | undefined;

function loadExecutorch(): ExecutorchModule | null {
  if (cachedExecutorch !== undefined) return cachedExecutorch;
  if (isUnsupportedHostRuntime()) {
    cachedExecutorch = null;
    return null;
  }
  try {
    // Static literal require so Metro bundles ExecuTorch in APK/IPA builds.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-executorch') as ExecutorchModule;
    if (mod && typeof mod.createLLMChatSession === 'function') {
      cachedExecutorch = mod;
      return mod;
    }
    cachedExecutorch = null;
    return null;
  } catch {
    cachedExecutorch = null;
    return null;
  }
}

function resolveModelConfig(
  exec: ExecutorchModule,
  executorchKey: string
): ExecutorchLLMConfig | null {
  const entry = exec.models?.llm?.[executorchKey];
  if (!entry) return null;
  // Prefer universal CPU XNNPACK variants over MLX/DEFAULT so iOS devices
  // never hit MLX Error::InvalidProgram when loading quantized .pte models.
  if ('XNNPACK_8DA4W' in entry && entry.XNNPACK_8DA4W) {
    return entry.XNNPACK_8DA4W;
  }
  if ('XNNPACK_8DA8W' in entry && entry.XNNPACK_8DA8W) {
    return entry.XNNPACK_8DA8W;
  }
  if ('XNNPACK_SPINQUANT' in entry && entry.XNNPACK_SPINQUANT) {
    return entry.XNNPACK_SPINQUANT;
  }
  if ('DEFAULT' in entry && entry.DEFAULT) {
    return entry.DEFAULT;
  }
  if ('modelPath' in entry) {
    return entry as ExecutorchLLMConfig;
  }
  return null;
}

function collectAllVariantUrls(exec: ExecutorchModule, executorchKey: string): string[] {
  const entry = exec.models?.llm?.[executorchKey];
  if (!entry) return [];
  const urlSet = new Set<string>();
  const addCfg = (cfg: unknown) => {
    if (cfg && typeof cfg === 'object' && 'modelPath' in cfg) {
      for (const u of extractRemoteUrls(cfg as ExecutorchLLMConfig)) {
        urlSet.add(u);
      }
    }
  };
  if ('modelPath' in entry) {
    addCfg(entry);
  } else {
    for (const val of Object.values(entry as Record<string, unknown>)) {
      addCfg(val);
    }
  }
  return Array.from(urlSet);
}

function extractRemoteUrls(cfg: ExecutorchLLMConfig): string[] {
  const urls: string[] = [];
  if (Array.isArray(cfg.modelPath)) {
    for (const u of cfg.modelPath) {
      if (typeof u === 'string' && /^https?:\/\//.test(u)) urls.push(u);
    }
  } else if (typeof cfg.modelPath === 'string' && /^https?:\/\//.test(cfg.modelPath)) {
    urls.push(cfg.modelPath);
  }
  if (typeof cfg.tokenizerPath === 'string' && /^https?:\/\//.test(cfg.tokenizerPath)) {
    urls.push(cfg.tokenizerPath);
  }
  if (
    typeof cfg.tokenizerConfigPath === 'string' &&
    /^https?:\/\//.test(cfg.tokenizerConfigPath)
  ) {
    urls.push(cfg.tokenizerConfigPath);
  }
  return urls;
}

export interface ModelCatalogDefinition {
  id: string;
  name: string;
  provider: string;
  sizeLabel: string;
  sizeBytes: number;
  minRamGb: number;
  description: string;
  recommended?: boolean;
  executorchKey: string;
}

export const LOCAL_AI_MODEL_CATALOG: readonly ModelCatalogDefinition[] = [
  {
    id: 'smollm2-360m-instruct',
    name: 'SmolLM2 360M Instruct',
    provider: 'Hugging Face / ExecuTorch',
    sizeLabel: '260 MB',
    sizeBytes: 260 * 1024 * 1024,
    minRamGb: 3,
    description: 'Ultra-light on-device model for quick receipt parsing on older phones.',
    executorchKey: 'SMOLLM2_360M',
  },
  {
    id: 'qwen25-05b-instruct',
    name: 'Qwen 2.5 0.5B Instruct',
    provider: 'Alibaba / ExecuTorch',
    sizeLabel: '390 MB',
    sizeBytes: 390 * 1024 * 1024,
    minRamGb: 4,
    description: 'Recommended balance of speed, accuracy, and structured JSON reliability.',
    recommended: true,
    executorchKey: 'QWEN2_5_0_5B',
  },
  {
    id: 'llama32-1b-spinquant',
    name: 'Llama 3.2 1B SpinQuant',
    provider: 'Meta / ExecuTorch',
    sizeLabel: '780 MB',
    sizeBytes: 780 * 1024 * 1024,
    minRamGb: 6,
    description: 'Highest local accuracy for messy receipts and natural-language Q&A.',
    executorchKey: 'LLAMA3_2_1B',
  },
];

// Cached installation & active download status (hydrated from disk via syncInstalledModelsFromDisk)
const installedModelIds = new Set<string>();
const downloadProgressMap = new Map<string, number>();

export function isExecutorchRuntimeLinked(): boolean {
  return loadExecutorch() !== null;
}

async function checkFileExists(pathOrUri: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const blobUtilMod = require('react-native-blob-util') as {
      default?: { fs?: { exists?: (p: string) => Promise<boolean> } };
      fs?: { exists?: (p: string) => Promise<boolean> };
    };
    const fsApi = blobUtilMod.default?.fs ?? blobUtilMod.fs;
    if (fsApi?.exists) {
      const normalized = pathOrUri.replace(/^file:\/\//, '');
      return await fsApi.exists(normalized);
    }
  } catch {
    // fallback to expo-file-system
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoFs = require('expo-file-system') as {
      File?: new (uri: string) => { exists: boolean };
    };
    if (expoFs.File) {
      const uri = pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`;
      return new expoFs.File(uri).exists;
    }
  } catch {
    // ignore
  }
  return false;
}

async function unlinkFile(pathOrUri: string): Promise<void> {
  const normalized = pathOrUri.replace(/^file:\/\//, '');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const blobUtilMod = require('react-native-blob-util') as {
      default?: { fs?: { exists?: (p: string) => Promise<boolean>; unlink?: (p: string) => Promise<void> } };
      fs?: { exists?: (p: string) => Promise<boolean>; unlink?: (p: string) => Promise<void> };
    };
    const fsApi = blobUtilMod.default?.fs ?? blobUtilMod.fs;
    if (fsApi?.exists && fsApi?.unlink) {
      if (await fsApi.exists(normalized)) {
        await fsApi.unlink(normalized);
        return;
      }
    }
  } catch {
    // fallback to expo-file-system
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoFs = require('expo-file-system') as {
      File?: new (uri: string) => { exists: boolean; delete: () => void };
    };
    if (expoFs.File) {
      const uri = pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`;
      const f = new expoFs.File(uri);
      if (f.exists) f.delete();
    }
  } catch {
    // ignore
  }
}

/**
 * Inspects ExecuTorch's persistent on-device cache directory so models downloaded
 * in previous sessions remain recognized as installed immediately after restart.
 */
export async function syncInstalledModelsFromDisk(): Promise<string[]> {
  const exec = loadExecutorch();
  if (!exec?.getResourceCachePath) return Array.from(installedModelIds);

  for (const def of LOCAL_AI_MODEL_CATALOG) {
    const cfg = resolveModelConfig(exec, def.executorchKey);
    if (!cfg) continue;
    const urls = extractRemoteUrls(cfg);
    if (urls.length === 0) continue;

    let allPresent = true;
    for (const url of urls) {
      const localPath = exec.getResourceCachePath(url);
      if (!(await checkFileExists(localPath))) {
        allPresent = false;
        break;
      }
    }

    if (allPresent) {
      installedModelIds.add(def.id);
      downloadProgressMap.set(def.id, 1);
    } else {
      installedModelIds.delete(def.id);
    }
  }

  return Array.from(installedModelIds);
}

export function getLocalAiModelCatalog(activeModelId: string | null): LocalAiModelInfo[] {
  const linked = isExecutorchRuntimeLinked();
  return LOCAL_AI_MODEL_CATALOG.map((def) => {
    const isDownloaded = installedModelIds.has(def.id);
    const progress = downloadProgressMap.get(def.id) ?? (isDownloaded ? 1 : 0);
    return {
      id: def.id,
      name: def.name,
      provider: def.provider,
      sizeLabel: def.sizeLabel,
      sizeBytes: def.sizeBytes,
      minRamGb: def.minRamGb,
      description: def.description,
      recommended: def.recommended,
      isDownloaded,
      isActive: isDownloaded && activeModelId === def.id,
      downloadProgress: progress,
      downloadStatus: !linked
        ? 'unsupported'
        : isDownloaded
          ? 'installed'
          : progress > 0 && progress < 1
            ? 'downloading'
            : 'not_installed',
    };
  });
}

export function getLocalAiRuntimeStatus(activeModelId: string | null): LocalAiRuntimeStatus {
  const ocrInfo = getOcrEngineInfo();
  const executorchLinked = isExecutorchRuntimeLinked();
  const activeDef = activeModelId
    ? LOCAL_AI_MODEL_CATALOG.find((m) => m.id === activeModelId) ?? null
    : null;
  const modelReady = Boolean(executorchLinked && activeDef && installedModelIds.has(activeDef.id));

  let statusMessage: string;
  if (modelReady && activeDef) {
    statusMessage = `Local LLM ready (${activeDef.name}) running 100% offline.`;
  } else if (executorchLinked) {
    statusMessage =
      'ExecuTorch native runtime is linked! Download an optional model below, or keep using Penny’s fast deterministic offline parser.';
  } else {
    statusMessage =
      'Penny’s deterministic offline receipt parser is active. Optional ExecuTorch LLM models require the installed APK/IPA build.';
  }

  return {
    executorchLinked,
    ocrAvailable: ocrInfo.available,
    ocrEngineLabel: ocrInfo.engineLabel,
    activeModelId: modelReady ? activeModelId : null,
    activeModelName: modelReady && activeDef ? activeDef.name : null,
    fallbackActive: !modelReady,
    statusMessage,
  };
}

/**
 * Downloads a user-approved local ExecuTorch model. Never called automatically.
 */
export async function downloadLocalAiModel(
  modelId: string,
  onProgress?: (progress: number) => void
): Promise<{ ok: boolean; message: string }> {
  const exec = loadExecutorch();
  const def = LOCAL_AI_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!def) {
    return { ok: false, message: 'Unknown AI model selected.' };
  }
  if (!exec?.download || !exec.models?.llm) {
    return {
      ok: false,
      message:
        'ExecuTorch native runtime is not linked in Expo Go. Install the Penny APK or IPA to download local LLM models.',
    };
  }
  const modelConfig = resolveModelConfig(exec, def.executorchKey);
  if (!modelConfig) {
    return {
      ok: false,
      message: `Model "${def.name}" is not available in the linked ExecuTorch registry.`,
    };
  }

  try {
    downloadProgressMap.set(modelId, 0.01);
    onProgress?.(0.01);
    await exec.download(modelConfig, {
      onProgress: (p) => {
        const clamped = Math.max(0, Math.min(1, p));
        downloadProgressMap.set(modelId, clamped);
        onProgress?.(clamped);
      },
    });
    installedModelIds.add(modelId);
    downloadProgressMap.set(modelId, 1);
    onProgress?.(1);
    return { ok: true, message: `${def.name} downloaded for offline use.` };
  } catch (err) {
    downloadProgressMap.delete(modelId);
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Model download failed.',
    };
  }
}

export function removeLocalAiModel(modelId: string): void {
  const exec = loadExecutorch();
  const def = LOCAL_AI_MODEL_CATALOG.find((m) => m.id === modelId);
  installedModelIds.delete(modelId);
  downloadProgressMap.delete(modelId);

  if (exec?.getResourceCachePath && def) {
    for (const url of collectAllVariantUrls(exec, def.executorchKey)) {
      const localPath = exec.getResourceCachePath(url);
      void unlinkFile(localPath);
    }
  }
}

function buildExtractionPrompt(
  ocrText: string,
  scanMode: ScanMode,
  categories: Category[],
  preferredCurrency: string
): string {
  const catNames = categories.map((c) => c.name).join(', ');
  return [
    'You are Penny AI, a strict offline receipt extraction engine.',
    'Return ONLY valid JSON matching the exact schema below. Do not invent missing values — use null.',
    'Never confuse subtotal, VAT, discount, cash tendered, or change with final total_minor.',
    'All monetary amounts must be integer minor units (e.g., ₱150.00 -> 15000).',
    `User scan mode: ${scanMode}. Preferred currency: ${preferredCurrency}.`,
    `Available categories: ${catNames}.`,
    'Schema:',
    '{"document_type":"expense_receipt|income_receipt|invoice|payment_confirmation|utility_bill|unknown","merchant":string|null,"transaction_type":"expense|income|unknown","transaction_date":"YYYY-MM-DD"|null,"currency":"PHP"|null,"subtotal_minor":int|null,"discount_minor":int|null,"tax_minor":int|null,"total_minor":int|null,"payment_method":string|null,"items":[{"name":string,"quantity":number,"unit_price_minor":int|null,"total_minor":int,"suggested_category":string|null}],"suggested_category":string|null,"notes":string|null,"missing_fields":string[],"warnings":string[]}',
    'OCR TEXT:',
    ocrText.slice(0, 3500),
  ].join('\n');
}

/**
 * Attempts local LLM receipt extraction using React Native ExecuTorch when linked and active.
 * Always falls back cleanly to null (so deterministic parser runs without blocking).
 */
export async function runLocalAiReceiptExtraction(params: {
  ocrText: string;
  scanMode: ScanMode;
  categories: Category[];
  preferredCurrency: string;
  activeModelId: string | null;
  aiEnabled: boolean;
}): Promise<{ aiOutput: ReceiptAiOutput | null; warning: string | null }> {
  if (!params.aiEnabled || !params.activeModelId || !params.ocrText.trim()) {
    return { aiOutput: null, warning: null };
  }

  const exec = loadExecutorch();
  if (!exec?.createLLMChatSession || !exec.download || !exec.models?.llm) {
    return { aiOutput: null, warning: null };
  }

  const def = LOCAL_AI_MODEL_CATALOG.find((m) => m.id === params.activeModelId);
  if (!def) {
    return { aiOutput: null, warning: null };
  }

  if (!installedModelIds.has(def.id)) {
    await syncInstalledModelsFromDisk();
    if (!installedModelIds.has(def.id)) {
      return { aiOutput: null, warning: null };
    }
  }

  const modelConfig = resolveModelConfig(exec, def.executorchKey);
  if (!modelConfig) {
    return { aiOutput: null, warning: null };
  }

  let session: Awaited<ReturnType<NonNullable<ExecutorchModule['createLLMChatSession']>>> | null =
    null;

  try {
    const localModel = await exec.download(modelConfig);
    session = await exec.createLLMChatSession(localModel, {
      generationConfig: { temperature: 0, maxNewTokens: 512 },
    });
    const prompt = buildExtractionPrompt(
      params.ocrText,
      params.scanMode,
      params.categories,
      params.preferredCurrency
    );
    const result = await session.sendMessage(prompt);
    const assistantMsg = [...result.messages].reverse().find((m) => m.role === 'assistant');
    if (!assistantMsg?.content) {
      return {
        aiOutput: null,
        warning: 'Local AI model returned no output; used deterministic parser.',
      };
    }
    const validated = parseAndValidateAiJson(assistantMsg.content);
    if (!validated.ok) {
      return {
        aiOutput: null,
        warning: `${validated.error} Fell back to deterministic parser.`,
      };
    }
    return { aiOutput: validated.data, warning: null };
  } catch {
    return {
      aiOutput: null,
      warning: 'Local LLM skipped on this device; parsed with Penny Smart Parser.',
    };
  } finally {
    try {
      session?.dispose();
    } catch {
      // ignore dispose error
    }
  }
}
