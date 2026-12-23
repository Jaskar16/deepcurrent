/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard-scss'],
  reportNeedlessDisables: true,
  rules: {
    // block__element--modifier names, as on the whole site
    'selector-class-pattern': [
      '^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$',
      { message: 'Class names are kebab-case with an optional __element and --modifier' },
    ],
    // 0.08, not 8%: opacity and colours use the same notation
    'alpha-value-notation': 'number',
    // (min-width: 75em), not (width >= 75em): also understood by Safari before 16.4, and the same text as in matchMedia()
    'media-feature-range-notation': 'prefix',
    // quotes on every font name, so 'Sora' and 'Hanken Grotesk' look alike
    'font-family-name-quotes': 'always-unless-keyword',
    // :not(a):not(.b), not :not(a, .b): the short form has a lower specificity, so the rule could lose to another one
    'selector-not-notation': 'simple',
    // the only prefixes in use, all three for Safari: iPhones need the first, older versions the other two
    'property-no-vendor-prefix': [true, { ignoreProperties: ['text-size-adjust', 'backdrop-filter', 'mask-image'] }],
  },
};
