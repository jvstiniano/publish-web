export type ColorSchemeName = 'light' | 'dark';

export interface SemanticTokenSet {
  bg: string;
  surface: string;
  'surface-raised': string;
  'surface-sunken': string;
  border: string;
  'border-strong': string;
  text: string;
  'text-muted': string;
  'text-faint': string;
  primary: string;
  'primary-fill': string;
  accent: string;
  info: string;
  success: string;
  warning: string;
  danger: string;
  paper: string;
  'paper-ink': string;
}

export const tokens: {
  aurora: string;
  light: SemanticTokenSet;
  dark: SemanticTokenSet;
} = {
  aurora: 'linear-gradient(120deg, #2F4BE0 0%, #5B43E5 45%, #C21577 100%)',
  light: {
    bg: '#F7F7FB',
    surface: '#FFFFFF',
    'surface-raised': '#FFFFFF',
    'surface-sunken': '#F0F0F7',
    border: '#E3E3EE',
    'border-strong': '#86849F',
    text: '#16142B',
    'text-muted': '#5A5873',
    'text-faint': '#86849F',
    primary: '#5B43E5',
    'primary-fill': '#5B43E5',
    accent: '#C21577',
    info: '#2F4BE0',
    success: '#127053',
    warning: '#A2510E',
    danger: '#C8283A',
    paper: '#FFFFFF',
    'paper-ink': '#16142B',
  },
  dark: {
    bg: '#110F24',
    surface: '#1A1733',
    'surface-raised': '#221E40',
    'surface-sunken': '#0B0919',
    border: '#2E2A52',
    'border-strong': '#7D7AA0',
    text: '#EDEBFA',
    'text-muted': '#A3A0C2',
    'text-faint': '#7D7AA0',
    primary: '#A08DFF',
    'primary-fill': '#6F58F2',
    accent: '#F567B3',
    info: '#7D95FF',
    success: '#5FD4AC',
    warning: '#F5AA5A',
    danger: '#FF7A85',
    paper: '#FFFFFF',
    'paper-ink': '#16142B',
  },
};
