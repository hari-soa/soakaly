import { badGateway } from '../../../shared/errors/app_error.js';

export const parseJsonReply = (reply: string): unknown => {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw badGateway('The AI answered in an unexpected format');
  }

  try {
    return JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw badGateway('The AI answered in an unexpected format');
  }
};
