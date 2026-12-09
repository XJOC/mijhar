/** Why a definition is refused. The editor turns a rule into a sentence; the server only says `invalid_input`. */
export type IssueRule =
  | 'version'
  | 'too_many'
  | 'too_large'
  | 'bad_length'
  | 'forbidden_text'
  | 'bad_value'
  | 'bad_count'
  | 'bad_enum'
  | 'not_allowed'
  | 'missing'
  | 'duplicate'
  | 'unknown_ref';

export interface BuilderIssue {
  /** Where, like `conditions[2].values[0]`. */
  path: string;
  rule: IssueRule;
}

export type Report = (path: string, rule: IssueRule | null) => void;
