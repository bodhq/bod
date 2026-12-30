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
        "declaration-property-value-allowed-list": {
          "font-weight": ["normal", "inherit", "200 800", "/^var\\(--/"],
          "font-family": [
            "inherit",
            "monospace",
            "emoji, sans-serif",
            '"Plus Jakarta Sans"',
            "/^var\\(--/",
          ],
        },
        "color-named": [
          "never",
          { ignoreFunctions: ["color-mix"], ignoreProperties: ["/mask/", "--drawer-ramp"] },
        ],
        "color-no-hex": true,
        "declaration-property-value-disallowed-list": {
          "/^border(?:-[a-z]+-[a-z]+)?-radius$/": [
            "/(?:^|[\\s/(,])(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)(?:px|rem|em)\\b/i",
          ],
          "/^(?:(?:column-|row-)?gap|(?:padding|margin|inset)(?:-[a-z-]+)?|top|bottom|left|right|font-size|line-height|letter-spacing)$/":
            ["/(?:^|[\\s/(,])-?(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)px\\b/i"],
          "/^(?:(?:column-|row-)?gap|(?:padding|margin)(?:-[a-z-]+)?)$/": [
            "/^(?!.*(?:clamp|min|max)\\().*?(?:^|[\\s/(,])-?(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)rem\\b/i",
          ],
          "/^transition(?:-property)?$/": ["/\\ball\\b/i"],
          "/^transition(?:-delay|-duration)?$/": [
            "/(?:^|[\\s,(])-?(?:[1-9]\\d*(?:\\.\\d+)?|0?\\.\\d*[1-9]\\d*)m?s\\b/i",
          ],
          "font-size": ["/^[0-9.]+rem$/i"],
          "text-transform": ["capitalize"],
          "/^(?:color|background(?:-color)?|border-color|outline-color|fill|stroke)$/": [
            "/^(?:rgba?|hsla?|oklch|oklab)\\(/i",
          ],
        },
      },
    },
    { files: ["**/*print*.css"], rules: { "declaration-property-value-allowed-list": null } },
    {
      files: ["packages/core-web/src/ui/styles/tokens.css"],
      rules: {
        "declaration-property-value-disallowed-list": null,
        "color-no-hex": null,
        "color-named": null,
      },
    },
  ],
};
