# Works Cited Generator

A minimal, privacy-preserving academic bibliography generator for GitHub Pages. It extracts footnotes and endnotes from Word documents and converts identifiable works into an editable, alphabetized bibliography.

## Usage

Upload a .docx, .docm, .odt or .rtf file, or upload/paste a text file containing notes. Legacy .doc documents should be saved as .docx first. Choose MHRA (default), Chicago notes and bibliography, MLA, or APA. Click **Copy with formatting** to copy the bibliography, including italics and hanging indents; alternatively use **Copy text**.

The citation parser recognizes common full and shortened references, natural and inverted author names, multiple citations separated by semicolons, book/chapter/article citations, dates and publishers, and selected editor/translator, edition, volume, issue, page range and DOI details. It merges compatible duplicate records without collapsing clearly distinct editions. The original citations and unmatched or ambiguous notes are available below the bibliography. No document or private citation data is sent to a server.

## Important limitations

This is a deterministic, heuristic tool rather than an authoritative citation database. Footnotes are sometimes incomplete or contain prose, irregular names, complex primary-source citations, repeated author references, malformed punctuation or unmarked titles. Review every entry and compare the original notes; some works may be missed or parsed incorrectly. Missing information is explicitly marked (e.g. [PUBLICATION DATE MISSING]). The generator never invents bibliographic information or fetches missing metadata. Verify article/chapter page ranges: a footnote may contain only the passage cited. Journal issue numbers and DOIs absent from an MHRA citation are also marked for review.

## Deployment

The root index.html is entirely self-contained and can be hosted on GitHub Pages without a build step or external dependencies. Create a public GitHub repository, commit index.html to the default branch, and in Settings → Pages select **Deploy from a branch**, your default branch and the root directory. The published URL is shown in Pages settings.

To develop the modular source, use the files in src/ and run `python3 build.py`. Run `node --test tests/engine.test.mjs` for parser tests. The optional browser integration test requires Playwright and a functioning Chromium installation; the document archive test uses the xml-js package as a Node DOM shim.

Style guides: [MHRA 4](https://www.mhra.org.uk/style/), [Chicago 18](https://www.chicagomanualofstyle.org/tools_citationguide.html), [MLA 9](https://style.mla.org/works-cited/citations-by-format/), [APA 7](https://apastyle.apa.org/).
