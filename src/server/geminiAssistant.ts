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
      'Не налаштовано GEMINI_API_KEY на сервері. Додайте ключ у Settings > Secrets.'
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

  // Step 1: Transcribe audio if audioBase64 is provided
  if (params.audioBase64) {
    const cleanMime = (params.mimeType || 'audio/webm').split(';')[0].trim();
    const transcribeResp = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: params.audioBase64,
            },
          },
          {
            text: 'Транскрибуй це голосове повідомлення точно тими словами, які вимовив користувач (українською або іншою мовою). Поверни лише розпізнаний текст без коментарів.',
          },
        ],
      },
    });
    transcript = (transcribeResp.text ?? '').trim();
    if (!transcript) {
      throw new Error('Не вдалося розпізнати мовлення. Спробуйте сказати чіткіше.');
    }
  }

  if (!transcript) {
    throw new Error('Порожня команда. Скажіть або введіть запит для помічника.');
  }

  // Step 2: Interpret command with gemini-4-hydrogen and timer function calling
  const systemInstruction = [
    'Ти — вбудований голосовий помічник Gemini для програми «Хронометр» (годинник і зворотній таймер у стилі Steam).',
    'Відповідай стисло, природною українською мовою (1-2 короткі речення), без зайвого форматування чи символів Markdown.',
    'Якщо користувач просить встановити, запустити, поставити на паузу, скинути, додати час, вимкнути будильник чи звук — обов’язково виклич відповідний інструмент.',
    'Якщо користувач просить "постав таймер на N хвилин" без уточнення, зазвичай варто встановити autoStart: true, якщо інше явно не зазначено ("просто встанови, не запускай").',
    `Поточний стан таймера: status=${params.context.status}, initialSeconds=${params.context.initialSeconds}, remainingSeconds=${params.context.remainingSeconds}, label="${params.context.timerLabel}", поточний час=${params.context.currentTime}.`,
  ].join(' ');

  const firstResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [{ role: 'user', parts: [{ text: transcript }] }],
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      tools: [{ functionDeclarations: timerToolDeclarations }],
    },
  });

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

  // If the model returned tool calls without a spoken text summary, get a concise confirmation
  if (!replyText && functionCalls.length > 0) {
    const previousContent = firstResp.candidates?.[0]?.content;
    if (previousContent) {
      const toolResponses = functionCalls.map((call) => ({
        functionResponse: {
          id: call.id,
          name: call.name ?? 'timer_action',
          response: { ok: true, executed: call.name, args: call.args ?? {} },
        },
      }));

      const followUpResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          { role: 'user', parts: [{ text: transcript }] },
          previousContent,
          { role: 'user', parts: toolResponses },
        ],
        config: {
          systemInstruction:
            'Дай коротке підтвердження виконаної дії українською мовою (1 коротке речення для озвучення голосом, без Markdown).',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      replyText = (followUpResp.text ?? '').trim();
    }
  }

  if (!replyText) {
    replyText = actions.length > 0 ? 'Готово, команду виконано.' : 'Запит оброблено.';
  }

  // Step 3: Synthesize spoken voice response via gemini-3.8-flash-lite-tts
  let audioBase64: string | null = null;
  if (params.speakReply !== false) {
    try {
      const ttsResp = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: replyText,
                speechMetadata: {
                  style: 'Дружній, чіткий та лаконічний голос помічника',
                },
              },
            ],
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
      });
      audioBase64 =
        ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;
    } catch {
      // If TTS fails or is throttled, still return transcript, actions, and text reply
      audioBase64 = null;
    }
  }

  return {
    transcript,
    replyText,
    actions,
    audioBase64,
  };
}
