import { readFileSync } from 'node:fs';
import { readModel } from '../network';

export const file = readFileSync(new URL('../model/symbols.bin', import.meta.url));
export const model = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
