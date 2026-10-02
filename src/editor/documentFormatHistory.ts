import { historyField, invertedEffects } from "@codemirror/commands";
import { EditorState, StateEffect, type EditorStateConfig } from "@codemirror/state";
import type { Eol } from "../storage/types";

export interface DocumentFormat { encoding: string; eol: Eol }
export interface DocumentFormatChange { before: DocumentFormat; after: DocumentFormat }
export const documentFormatEffect = StateEffect.define<DocumentFormatChange>();
export const documentFormatHistory = invertedEffects.of(transaction => transaction.effects
  .filter(effect => effect.is(documentFormatEffect))
  .map(effect => documentFormatEffect.of({ before: effect.value.after, after: effect.value.before })).reverse());

interface HistoryEventWithEffects { effects: StateEffect<unknown>[] }
interface HistoryWithEffects { done: HistoryEventWithEffects[]; undone: HistoryEventWithEffects[] }
interface SerializedFormatHistory { version: 1; done: DocumentFormatChange[][]; undone: DocumentFormatChange[][] }
const FORMAT_HISTORY_KEY = "mdreaderDocumentFormatHistory";
const failure = () => new Error("文档格式撤销历史与当前编辑器不兼容，已停止窗口转移以保留原窗口内容");
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const validFormat = (value: unknown): value is DocumentFormat => object(value) && typeof value.encoding === "string"
  && value.encoding.length > 0 && value.encoding.length <= 64 && !/[\u0000-\u001f]/.test(value.encoding) && (value.eol === "lf" || value.eol === "crlf");
const validChange = (value: unknown): value is DocumentFormatChange => object(value) && validFormat(value.before) && validFormat(value.after);
const copyChange = (change: DocumentFormatChange): DocumentFormatChange => ({ before: { ...change.before }, after: { ...change.after } });

/** Narrow adapter for the installed CM history layout. CM's own JSON intentionally omits effects.
 * Only newly deserialized event objects are changed; retained/live editor states stay immutable.
 * Structure checks and round-trip tests must pass when @codemirror/commands is upgraded.
 */
function historyEvents(state: EditorState): HistoryWithEffects | null {
  const history: unknown = state.field(historyField, false);
  if (history === undefined) return null;
  if (!object(history) || !Array.isArray(history.done) || !Array.isArray(history.undone)) throw failure();
  for (const branch of [history.done, history.undone]) for (const event of branch) {
    if (!object(event) || !Array.isArray(event.effects) || !event.effects.every(effect => effect instanceof StateEffect)) throw failure();
  }
  return history as unknown as HistoryWithEffects;
}

export function validateDocumentFormatHistoryJSON(json: unknown): void {
  if (!object(json) || !(FORMAT_HISTORY_KEY in json)) return;
  const data = json[FORMAT_HISTORY_KEY]; const history = json.history;
  if (!object(data) || data.version !== 1 || !object(history)) throw failure();
  for (const branch of ["done", "undone"] as const) {
    const records = data[branch], events = history[branch];
    if (!Array.isArray(records) || !Array.isArray(events) || records.length !== events.length || records.length > 10000) throw failure();
    for (const effects of records) if (!Array.isArray(effects) || effects.length > 100 || !effects.every(validChange)) throw failure();
  }
}

/** Replacement for state.toJSON({history: historyField}) when transferring windows. */
export function serializeDocumentEditorState(state: EditorState): Record<string, unknown> {
  const json = state.toJSON({ history: historyField }) as Record<string, unknown>;
  const events = historyEvents(state);
  if (!events) return json;
  let hasEffects = false;
  const formats = (branch: HistoryEventWithEffects[]) => branch.map(event => event.effects.flatMap(effect => {
    if (!effect.is(documentFormatEffect)) return [];
    if (!validChange(effect.value)) throw failure();
    hasEffects = true; return [copyChange(effect.value)];
  }));
  const extra: SerializedFormatHistory = { version: 1, done: formats(events.done), undone: formats(events.undone) };
  if (hasEffects) { json[FORMAT_HISTORY_KEY] = extra; validateDocumentFormatHistoryJSON(json); }
  return json;
}

/** Replacement for EditorState.fromJSON used by SourceEditor and transfer preflight. */
export function restoreDocumentEditorState(json: unknown, config: EditorStateConfig = {}): EditorState {
  validateDocumentFormatHistoryJSON(json);
  const state = EditorState.fromJSON(json, config, { history: historyField });
  if (!object(json) || !(FORMAT_HISTORY_KEY in json)) return state;
  const data = json[FORMAT_HISTORY_KEY] as SerializedFormatHistory;
  const events = historyEvents(state);
  if (!events) throw failure();
  for (const branch of ["done", "undone"] as const) {
    if (events[branch].length !== data[branch].length) throw failure();
    for (let index = 0; index < events[branch].length; index++) {
      if (events[branch][index].effects.length) throw failure();
      events[branch][index].effects = data[branch][index].map(change => documentFormatEffect.of(copyChange(change)));
    }
  }
  return state;
}
