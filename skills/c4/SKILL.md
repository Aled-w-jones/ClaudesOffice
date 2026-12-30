---
name: c4
description: Draw or update the C4 architecture whiteboards in Claude's Office. Use when the user asks for the C4 or architecture board, or after a major part of the project is added, removed or reconnected.
---

# Draw the C4 whiteboards

Write `.office/c4.json` in the project root. Claude's Office redraws the three whiteboards as soon as the file is saved, and tells you if something in it is wrong.

## First map

When the office asks for a first map as part of hooking in, keep it quick. It gives you and your agents something to find their way by, and it gets better as the work goes on.

- Spend about five tool calls: list the top folders, read the README and the main manifest, and open an entry point or two.
- Draw 3 to 7 containers, each with its `paths`, plus the people and outside systems you're sure of.
- Draw only links you have seen in the code. Leave `components` out rather than guess.

## A full map, or a change to one

1. Look at the code first: the folders, the manifests (such as `package.json`, `*.csproj` or `pyproject.toml`) and the entry points. Read enough to be sure of the arrows. Don't guess them.
2. If the file exists, change only what is out of date.
3. Write the file in the shape below.

## The file

```json
{
  "name": "Corner Shop",
  "context": {
    "nodes": [
      { "id": "shopper", "kind": "person", "name": "Shopper", "desc": "Buys things online" },
      { "id": "shop", "kind": "system", "name": "Corner Shop", "desc": "Sells and ships groceries", "paths": [""] },
      { "id": "pay", "kind": "external", "name": "Card payments", "desc": "Takes the money" }
    ],
    "links": [
      { "from": "shopper", "to": "shop", "label": "orders from" },
      { "from": "shop", "to": "pay", "label": "charges cards" }
    ]
  },
  "containers": {
    "nodes": [
      { "id": "web", "kind": "container", "name": "Web shop", "tech": "React", "desc": "What shoppers see", "paths": ["web"] },
      { "id": "db", "kind": "database", "name": "Database", "tech": "PostgreSQL", "desc": "Orders and stock", "paths": ["db"] }
    ],
    "links": [{ "from": "web", "to": "db", "label": "reads and writes" }]
  },
  "components": {
    "of": "Web shop",
    "nodes": [{ "id": "basket", "kind": "component", "name": "Basket", "desc": "Holds the order", "paths": ["web/basket"] }],
    "links": []
  }
}
```

- `kind` is one of `person`, `system`, `external`, `container`, `database` or `component`.
- `paths` lists the folders or files a box covers, relative to the project root. The office lights a box up while someone works in them, and tells every new agent where things are, so give every box that has code its paths.
- Keep each level to about 8 boxes, and never more than 12. Use names of up to 3 words, descriptions of up to 5, and link labels of up to 3.
- `components` shows the inside of one container. Pick the one that matters most and name it in `of`.
