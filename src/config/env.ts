import { z } from 'zod';

const ENV_SCHEMA = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_SSL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  JWT_TOKEN: z.string().min(32),
  JWT_EXPIRES_IN: z.string().min(2).default('30d'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  APP_URL: z.url().default('http://localhost:5173'),
  PUBLIC_API_URL: z.url().default('http://localhost:3000'),
  UPLOADS_DIR: z.string().min(1).default('uploads'),
  MAX_IMAGE_MB: z.coerce.number().positive().default(5),
  MAX_AI_FILE_MB: z.coerce.number().positive().default(30),
  GOOGLE_CLIENT_ID: z.string().default(''),
  APPLE_CLIENT_ID: z.string().default(''),
  AI_PROVIDER: z.enum(['anthropic', 'openai']).default('anthropic'),
  AI_API_KEY: z.string().default(''),
  AI_MODEL: z.string().default(''),
  TRANSCRIPTION_API_KEY: z.string().default(''),
  TRANSCRIPTION_MODEL: z.string().min(1).default('whisper-1'),
  FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  database: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    ssl: boolean;
  };
  jwt: {
    secret: string;
    expiresIn: string;
  };
  corsOrigins: string[];
  appUrl: string;
  publicApiUrl: string;
  uploadsDir: string;
  maxImageBytes: number;
  maxAiFileBytes: number;
  googleClientId: string;
  appleClientId: string;
  ai: {
    provider: 'anthropic' | 'openai';
    apiKey: string;
    model: string;
  };
  transcription: {
    apiKey: string;
    model: string;
  };
  ffmpegPath: string;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

const DEFAULT_AI_MODELS = {
  anthropic: 'claude-sonnet-5-5',
  openai: 'gpt-4o',
} as const;

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const env = ENV_SCHEMA.parse(source);

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    database: {
      host: env.DB_HOST,
      port: env.DB_PORT,
      name: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      ssl: env.DB_SSL,
    },
    jwt: {
      secret: env.JWT_TOKEN,
      expiresIn: env.JWT_EXPIRES_IN,
    },
    corsOrigins: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
    appUrl: trimTrailingSlash(env.APP_URL),
    publicApiUrl: trimTrailingSlash(env.PUBLIC_API_URL),
    uploadsDir: env.UPLOADS_DIR,
    maxImageBytes: Math.round(env.MAX_IMAGE_MB * BYTES_PER_MEGABYTE),
    maxAiFileBytes: Math.round(env.MAX_AI_FILE_MB * BYTES_PER_MEGABYTE),
    googleClientId: env.GOOGLE_CLIENT_ID,
    appleClientId: env.APPLE_CLIENT_ID,
    ai: {
      provider: env.AI_PROVIDER,
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL || DEFAULT_AI_MODELS[env.AI_PROVIDER],
    },
    transcription: {
      apiKey: env.TRANSCRIPTION_API_KEY || (env.AI_PROVIDER === 'openai' ? env.AI_API_KEY : ''),
      model: env.TRANSCRIPTION_MODEL,
    },
    ffmpegPath: env.FFMPEG_PATH,
  };
};
