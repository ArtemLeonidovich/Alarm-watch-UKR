import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
} from '@google/genai';

export interface TimerContextPayload {
  status: string;
  initialSeconds: number;
  remainingSeconds: number;
  timerLabel: string;
  currentTime: string;
}

export interface AssistantAction {
  type:
    | 'set_timer'
    | 'start_timer'
    | 'pause_timer'
    | 'reset_timer'
    | 'add_time'
    | 'stop_alarm'
    | 'set_sound_enabled';
  args: Record<string, unknown>;
}

export interface VoiceAssistantResponse {
  transcript: string;
  replyText: string;
  actions: AssistantAction[];
  audioBase64: string | null;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Не налаштовано GEMINI_API_KEY на сервері. Перевірте ключ у Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

function formatFriendlyGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) return raw;
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return 'Помилка ключа API. Перевірте GEMINI_API_KEY у Settings > Secrets.';
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'Сервіс Gemini тимчасово перевантажений. Спробуйте ще раз через кілька секунд.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'Перевищено ліміт запитів Gemini API. Спробуйте трохи пізніше.';
  }
  if (raw.includes('Не вдалося розпізнати') || raw.includes('Порожня команда')) {
    return raw;
  }
  return 'Не вдалося обробити голосову команду. Спробуйте ще раз.';
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientError(err)) {
        const delayMs = 350 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const timerToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'set_timer',
    description:
      'Set the countdown timer duration in hours, minutes, and seconds, optionally with a label and whether to start immediately.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hours: {
          type: Type.INTEGER,
          description: 'Number of hours (0 to 99).',
        },
        minutes: {
          type: Type.INTEGER,
          description: 'Number of minutes (0 to 59).',
        },
        seconds: {
          type: Type.INTEGER,
          description: 'Number of seconds (0 to 59).',
        },
        label: {
          type: Type.STRING,
          description: 'Optional short Ukrainian label for the timer session.',
        },
        autoStart: {
          type: Type.BOOLEAN,
          description:
            'True if the user asked to start/launch the timer immediately.',
        },
      },
      required: ['hours', 'minutes', 'seconds', 'autoStart'],
    },
  },
  {
    name: 'start_timer',
    description: 'Start or resume the countdown timer.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'pause_timer',
    description: 'Pause the currently running countdown timer.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'reset_timer',
    description: 'Reset the countdown timer back to its configured duration.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'add_time',
    description:
      'Add or subtract seconds from the timer (positive to add time, negative to subtract).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        seconds: {
          type: Type.INTEGER,
          description: 'Number of seconds to add (e.g. 60 for +1 minute).',
        },
      },
      required: ['seconds'],
    },
  },
  {
    name: 'stop_alarm',
    description: 'Stop the ringing timer completion alarm sound.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'set_sound_enabled',
    description: 'Mute or unmute timer alert sounds.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: 'True to enable sound, false to mute.',
        },
      },
      required: ['enabled'],
    },
  },
];

export async function processVoiceOrTextCommand(params: {
  audioBase64?: string;
  mimeType?: string;
  textCommand?: string;
  context: TimerContextPayload;
  speakReply?: boolean;
}): Promise<VoiceAssistantResponse> {
  const ai = getAiClient();
  let transcript = (params.textCommand ?? '').trim();

  try {
    // Step 1: Transcribe audio if audioBase64 is provided
    if (params.audioBase64) {
      const cleanMime = (params.mimeType || 'audio/wav').split(';')[0].trim();
      const transcribePrompt =
        'Транскрибуй це голосове повідомлення точно тими словами, які вимовив користувач (українською або іншою мовою). Поверни лише розпізнаний текст без зайвих символів або лапок.';
      const audioContents = {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: params.audioBase64,
            },
          },
          {
            text: transcribePrompt,
          },
        ],
      };

      let transcribeResp;
      try {
        transcribeResp = await callWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: audioContents,
          })
        );
      } catch (err) {
        if (isTransientError(err)) {
          transcribeResp = await callWithRetry(() =>
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: audioContents,
            })
          );
        } else {
          throw err;
        }
      }

      transcript = (transcribeResp.text ?? '').trim();
      if (!transcript) {
        throw new Error('Не вдалося розпізнати мовлення. Спробуйте сказати чіткіше.');
      }
    }

    if (!transcript) {
      throw new Error('Порожня команда. Скажіть або введіть запит для помічника.');
    }

    // Step 2: Interpret command with gemini-4-hydrogen (fallback to gemini-3.1-flash-lite if 503)
    const systemInstruction = [
      'Ти — вбудований голосовий помічник Gemini для програми «Хронометр» (годинник і зворотній таймер у стилі Steam).',
      'Відповідай стисло, природною українською мовою (1-2 короткі речення), без Markdown і без символів форматування.',
      'Якщо користувач просить встановити, запустити, поставити на паузу, скинути, додати час, вимкнути будильник чи звук — обов’язково виклич відповідний інструмент.',
      'Якщо користувач просить "постав таймер на N хвилин" без уточнення, встановлюй autoStart: true, якщо інше явно не сказано.',
      `Поточний стан таймера: status=${params.context.status}, initialSeconds=${params.context.initialSeconds}, remainingSeconds=${params.context.remainingSeconds}, label="${params.context.timerLabel}", поточний час=${params.context.currentTime}.`,
    ].join(' ');

    const runInterpretation = async (model: string, useLowThinking: boolean) =>
      ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: transcript }] }],
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          tools: [{ functionDeclarations: timerToolDeclarations }],
        },
      });

    let firstResp;
    try {
      firstResp = await callWithRetry(() =>
        runInterpretation('gemini-4-hydrogen', true)
      );
    } catch (err) {
      if (isTransientError(err)) {
        firstResp = await callWithRetry(() =>
          runInterpretation('gemini-3.1-flash-lite', false)
        );
      } else {
        throw err;
      }
    }

    const actions: AssistantAction[] = [];
    const functionCalls = firstResp.functionCalls ?? [];

    for (const call of functionCalls) {
      if (!call.name) continue;
      if (
        call.name === 'set_timer' ||
        call.name === 'start_timer' ||
        call.name === 'pause_timer' ||
        call.name === 'reset_timer' ||
        call.name === 'add_time' ||
        call.name === 'stop_alarm' ||
        call.name === 'set_sound_enabled'
      ) {
        actions.push({
          type: call.name,
          args: (call.args as Record<string, unknown>) ?? {},
        });
      }
    }

    let replyText = (firstResp.text ?? '').trim();

    if (!replyText && actions.length > 0) {
      const firstAction = actions[0];
      if (firstAction.type === 'set_timer') {
        const h = Number(firstAction.args.hours ?? 0);
        const m = Number(firstAction.args.minutes ?? 0);
        const s = Number(firstAction.args.seconds ?? 0);
        const parts: string[] = [];
        if (h > 0) parts.push(`${h} год`);
        if (m > 0) parts.push(`${m} хв`);
        if (s > 0) parts.push(`${s} сек`);
        const durText = parts.length > 0 ? parts.join(' ') : '0 сек';
        replyText = firstAction.args.autoStart
          ? `Таймер на ${durText} встановлено та запущено.`
          : `Таймер на ${durText} встановлено.`;
      } else if (firstAction.type === 'start_timer') {
        replyText = 'Таймер запущено.';
      } else if (firstAction.type === 'pause_timer') {
        replyText = 'Таймер поставлено на паузу.';
      } else if (firstAction.type === 'reset_timer') {
        replyText = 'Таймер скинуто.';
      } else if (firstAction.type === 'add_time') {
        const sec = Number(firstAction.args.seconds ?? 0);
        replyText =
          sec >= 0
            ? `Додано ${sec} секунд до таймера.`
            : `Зменшено час на ${Math.abs(sec)} секунд.`;
      } else if (firstAction.type === 'stop_alarm') {
        replyText = 'Звуковий сигнал зупинено.';
      } else if (firstAction.type === 'set_sound_enabled') {
        replyText = firstAction.args.enabled
          ? 'Звукові сповіщення увімкнено.'
          : 'Звукові сповіщення вимкнено.';
      }
    }

    if (!replyText) {
      replyText = actions.length > 0 ? 'Готово, команду виконано.' : 'Запит оброблено.';
    }

    // Step 3: Synthesize spoken voice response via gemini-3.8-flash-lite-tts with strict 4s timeout
    let audioBase64: string | null = null;
    if (params.speakReply !== false) {
      try {
        const ttsPromise = ai.models
          .generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [{ text: replyText }],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            },
          })
          .catch(() => null);
        const timeoutPromise = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 4000)
        );
        const ttsResp = await Promise.race([ttsPromise, timeoutPromise]);
        if (ttsResp) {
          const parts = ttsResp.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find((p) => Boolean(p.inlineData?.data));
          audioBase64 = audioPart?.inlineData?.data ?? null;
        }
      } catch {
        audioBase64 = null;
      }
    }

    return {
      transcript,
      replyText,
      actions,
      audioBase64,
    };
  } catch (err) {
    throw new Error(formatFriendlyGeminiError(err));
  }
}
