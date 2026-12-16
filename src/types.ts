// Codex CLI StatuslineState & UiTree protocol types (derived from openai/codex statusline.d.ts)

export interface RateLimitWindow {
  used_percent: number;
  window_minutes: number | null;
  resets_at: number | null;
}

export interface RateLimitSnapshot {
  limit_id: string;
  limit_name: string | null;
  primary_limit: RateLimitWindow | null;
  secondary_limit: RateLimitWindow | null;
}

export interface Account {
  rate_limits?: RateLimitSnapshot[];
  workspace?: { headline?: string };
}

export type RunState = 'starting' | 'ready' | 'working' | 'waiting' | 'thinking';

export interface AppInfo {
  cli_version?: string;
  ui_extensions_version?: number;
  display_mode?: 'standard' | 'raw';
}

export interface ContextInfo {
  context_window_size?: number;
  used_tokens?: number;
  used_percentage?: number;
}

export interface TokenUsage {
  total_input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_write_input_tokens?: number;
  other_input_tokens?: number;
  output_tokens?: number;
}

export interface CostInfo {
  total_cost_usd?: number;
  total_credits?: number;
}

export interface ModelInfo {
  access_program?: 'standard' | 'daybreak_blue' | 'daybreak_red';
  display_name?: string;
  id?: string;
  provider?: string;
  reasoning_level?: string;
  service_tier?: string;
  service_tier_display_name?: string;
}

export type PermissionsInfo = {
  display_name?: string;
  profile_id?: string;
  type?: 'managed' | 'disabled' | 'external';
  file_system?: { type: 'restricted' | 'unrestricted' };
  network?: 'restricted' | 'enabled';
};

export interface ApprovalInfo {
  policy?: 'untrusted' | 'on-request' | 'granular' | 'never';
  reviewer?: 'user' | 'auto-review';
}

export interface ThreadInfo {
  id?: string;
  name?: string | null;
  agent?: { state?: RunState | string };
  model?: ModelInfo;
  workspace?: { cwd?: string };
  usage?: {
    context?: ContextInfo;
    total?: TokenUsage;
    cost?: CostInfo;
  };
  approval?: ApprovalInfo;
  permissions?: PermissionsInfo;
}

export interface StatuslineState {
  account?: Account;
  app?: AppInfo;
  config?: { statusline_items?: string[]; profile?: string };
  thread?: ThreadInfo;
}

// Codex UI Extensions Tree types

export type StatusColor =
  | 'status-model'
  | 'status-path'
  | 'status-branch'
  | 'status-state'
  | 'status-usage'
  | 'status-limit'
  | 'status-metadata'
  | 'status-mode'
  | 'status-thread'
  | 'status-progress';

export type NamedColor =
  | 'primary'
  | 'surface'
  | 'accent'
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | StatusColor;

export type HexRgb = `#${string}`;
export type UiColor = NamedColor | HexRgb;

export interface TextProps {
  color?: UiColor;
  weight?: 'normal' | 'bold';
  italic?: boolean;
  underline?: boolean;
  preserveWhitespace?: boolean;
  maxLines?: number;
}

export interface RowProps {
  gap: number;
  rowGap?: number;
  background?: UiColor;
  wrap?: 'nowrap' | 'wrap';
  justify?: 'start' | 'center' | 'end' | 'between';
}

export interface ColProps {
  gap: number;
}

export type UiElement =
  | string
  | { type: 'text'; props?: TextProps; children: Array<UiElement | null> }
  | { type: 'row'; props: RowProps; children: Array<UiElement | null> }
  | { type: 'col'; props: ColProps; children: Array<UiElement | null> }
  | { type: 'bold'; children: Array<UiElement | null> }
  | { type: 'italic'; children: Array<UiElement | null> }
  | { type: 'underline'; children: Array<UiElement | null> }
  | { type: 'code'; children: Array<UiElement | null> }
  | { type: 'spacer' };

export type UiTree = UiElement | null;

// Styled inline span used by segments before boxing into a UiTree card
export interface StyledSpan {
  text: string;
  color?: UiColor;
  bold?: boolean;
  italic?: boolean;
}

export type StyledLine = StyledSpan[];

export interface CardData {
  id: string;
  priority: number;
  /** Single dense line used for 3-row full-bordered cards (rounded/square/double/thick/ascii) */
  compact: StyledLine;
  /** Two lines used for 3-row open-bottom and 2-row surface/none cards */
  lines: StyledLine[];
}

export interface Segment {
  id: string;
  priority: number;
  enabled(state: StatuslineState): boolean;
  render(state: StatuslineState): CardData;
}

export type BorderStyle =
  | 'rounded'
  | 'square'
  | 'double'
  | 'thick'
  | 'ascii'
  | 'open'
  | 'surface'
  | 'none';

export interface StatusBlocksConfig {
  segments?: string[];
  border?: BorderStyle;
}
