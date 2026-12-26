import type { Sheets } from '@/core/contracts';
import type { View } from './hyper';

/** Fila del historial de `Calculator.astro`: pulsarla la recupera y su botón la guarda en la hoja. */
export type HistoryRow = {
  readonly text: string;
  readonly result: string;
  readonly detail?: string;
  readonly recall: string;
  readonly keep: string;
};

export const historyRow = (index: number, text: string, result: string, detail?: string): HistoryRow =>
  ({ text, result, ...(detail !== undefined && { detail }), recall: `recall:${index}`, keep: `keep:${index}` });

/** Acción `keep`: guarda la cuenta tal como se lee en ese momento. */
export const keepRow = (sheets: Sheets, view: View, index: string): void => {
  const { text: expression, result, detail } = (view['history'] as HistoryRow[])[Number(index)]!;
  sheets.add({ expression, result, ...(detail !== undefined && { detail }) });
};
