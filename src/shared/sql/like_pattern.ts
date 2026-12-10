export const escapeLikePattern = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

export const toContainsPattern = (value: string): string => `%${escapeLikePattern(value.trim())}%`;

export const toPrefixPattern = (value: string): string => `${escapeLikePattern(value.trim())}%`;
