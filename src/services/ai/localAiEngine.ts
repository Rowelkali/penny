import type {
  Category,
  LocalAiModelInfo,
  LocalAiRuntimeStatus,
  ReceiptAiOutput,
  ScanMode,
} from '@/types/models';
import { getOcrEngineInfo } from './ocrEngine';
import { parseAndValidateAiJson } from './receiptSchemas';

interface ExecutorchModule {
  download?: (
    source: unknown,
    options?: { onProgress?: (progress: number) => void; signal?: AbortSignal }
  ) => Promise<unknown>;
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
    llm?: Record<string, unknown>;
  };
}

function loadExecutorch(): ExecutorchModule | null {
  try {
    // Dynamic require so Expo Go, Jest/Node, and standard builds work without errors.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkgName = 'react-native-executorch';
    const mod = require(pkgName) as ExecutorchModule;
    if (mod && typeof mod.createLLMChatSession === 'function') {
      return mod;
    }
    return null;
  } catch {
    return null;
  }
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
    executorchKey: 'SMOLLM2_1_360M_INSTRUCT',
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
    executorchKey: 'QWEN2_5_0_5B_INSTRUCT',
  },
  {
    id: 'llama32-1b-spinquant',
    name: 'Llama 3.2 1B SpinQuant',
    provider: 'Meta / ExecuTorch',
    sizeLabel: '780 MB',
    sizeBytes: 780 * 1024 * 1024,
    minRamGb: 6,
    description: 'Highest local accuracy for messy receipts and natural-language Q&A.',
    executorchKey: 'LLAMA3_2_1B_SPINQUANT',
  },
];

// In-memory state for active runtime downloads/installed models (never auto-downloads).
const installedModelIds = new Set<string>();
const downloadProgressMap = new Map<string, number>();

export function isExecutorchRuntimeLinked(): boolean {
  return loadExecutorch() !== null;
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
      'ExecuTorch runtime is ready. Download an optional model below, or use Penny’s fast deterministic offline parser.';
  } else {
    statusMessage =
      'Penny’s deterministic offline receipt parser is active. Optional ExecuTorch LLM models require a custom native build with react-native-executorch.';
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
        'ExecuTorch native runtime is not linked in this build. Penny continues to work fully offline using its deterministic receipt parser.',
    };
  }
  const modelConfig = exec.models.llm[def.executorchKey];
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
  installedModelIds.delete(modelId);
  downloadProgressMap.delete(modelId);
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
  if (!def || !installedModelIds.has(def.id)) {
    return { aiOutput: null, warning: null };
  }

  const modelConfig = exec.models.llm[def.executorchKey];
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
      return { aiOutput: null, warning: 'Local AI model returned no output; used deterministic parser.' };
    }
    const validated = parseAndValidateAiJson(assistantMsg.content);
    if (!validated.ok) {
      return {
        aiOutput: null,
        warning: `${validated.error} Fell back to deterministic parser.`,
      };
    }
    return { aiOutput: validated.data, warning: null };
  } catch (err) {
    return {
      aiOutput: null,
      warning:
        err instanceof Error
          ? `Local AI unavailable (${err.message}); used deterministic parser.`
          : 'Local AI failed; used deterministic parser.',
    };
  } finally {
    try {
      session?.dispose();
    } catch {
      // ignore dispose error
    }
  }
}
