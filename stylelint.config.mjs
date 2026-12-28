// biome hlida deklarace uvnitr pravidla, stylelint vztahy mezi nimi a selektory
export default {
  ignoreFiles: ["**/node_modules/**", "**/dist/**", "**/build/**"],
  rules: {
    "no-duplicate-selectors": true,
    "no-duplicate-at-import-rules": true,
    "keyframe-block-no-duplicate-selectors": true,
    "font-family-no-duplicate-names": true,
    "shorthand-property-no-redundant-values": true,
    "declaration-block-no-redundant-longhand-properties": [true, { severity: "warning" }],
  },
  overrides: [
    {
      files: [
        "apps/web/src/**/*.css",
        "packages/core-web/src/**/*.css",
        "modules/*/web/src/**/*.css",
      ],
      rules: {
        "declaration-property-value-disallowed-list": {
          "/^border(?:-[a-z]+-[a-z]+)?-radius$/": [
            "/(?:^|[\\s/(,])(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)(?:px|rem|em)\\b/i",
          ],
          "/^(?:(?:column-|row-)?gap|(?:padding|margin|inset)(?:-[a-z-]+)?|top|bottom|left|right|font-size|line-height|letter-spacing)$/":
            ["/(?:^|[\\s/(,])-?(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)px\\b/i"],
          "/^transition(?:-property)?$/": ["/\\ball\\b/i"],
          "/^transition(?:-delay|-duration)?$/": [
            "/(?:^|[\\s,(])-?(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)m?s\\b/i",
          ],
          "text-transform": ["capitalize"],
          "/^(?:color|background(?:-color)?|border-color|outline-color|fill|stroke)$/": [
            "/^(?:#[a-f0-9]{3,8}\\b|(?:rgba?|hsla?|oklch|oklab)\\()/i",
          ],
        },
      },
    },
    {
      files: ["packages/core-web/src/ui/styles/tokens.css"],
      rules: { "declaration-property-value-disallowed-list": null },
    },
  ],
};
