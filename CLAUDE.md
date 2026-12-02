# Consignes pour Claude

## Lecture de documents : utiliser MarkItDown

Pour lire un PDF, une page HTML, un fichier Word/Excel/PowerPoint, convertir
d'abord en Markdown avec `markitdown` (Microsoft) au lieu de lire le fichier brut.
Cela retire le code HTML, les scripts et la mise en forme, et économise des tokens.

```bash
markitdown fichier.pdf > fichier.md      # PDF, .docx, .xlsx, .pptx, .html
curl -sL "$URL" | markitdown > page.md   # page web téléchargée
```

Puis ne lire que les parties utiles de `fichier.md` (grep, head, plage de lignes).

Si la commande est absente : `pip install 'markitdown[pdf,docx,xlsx,pptx]'`.
