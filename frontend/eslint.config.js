import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// Physical-direction Tailwind classes break the layout when the page flips
// between rtl and ltr, so only the logical ones (ms-, me-, ps-, pe-, start-,
// end-) are allowed.
const physicalClass = String.raw`(^|[\s:])-?(m[lr]|p[lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr])-|(^|[\s:])(text|float|clear)-(left|right)(\s|$)|(^|[\s:])(border|rounded)-[lr](\s|$)`;
const physicalClassMessage =
  'Use logical Tailwind classes (ms-, me-, ps-, pe-, start-, end-, text-start, text-end).';

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strict,
      reactHooks.configs.flat.recommended,
    ],
    rules: {
      // AGENTS.md section A, rule 2: split a file past ~350 lines or a
      // function past ~60 by responsibility.
      'max-lines': ['error', { max: 350, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': [
        'error',
        { max: 60, skipBlankLines: true, skipComments: true },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='className'] Literal[value=/${physicalClass}/]`,
          message: physicalClassMessage,
        },
        {
          selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=/${physicalClass}/]`,
          message: physicalClassMessage,
        },
      ],
    },
  },
]);
