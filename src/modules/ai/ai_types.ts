export type AiSource =
  | { kind: 'text'; text: string }
  | { kind: 'image'; mimeType: string; base64: string };

export interface AiRequest {
  system: string;
  sources: AiSource[];
}

export interface AiProvider {
  generate: (request: AiRequest) => Promise<unknown>;
}

export type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

export interface UploadedFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}
