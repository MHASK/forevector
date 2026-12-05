# onnich

The Rust crates of [Onnich](https://github.com/MHASK/forevector), an open-source
design editor, in one place.

| Module | Crate | What it does |
| --- | --- | --- |
| `onnich::fig` | `onnich-fig` | Reads Figma `.fig` files: the archive, its records, and pages with their instances expanded. |
| `onnich::scene_graph` | `onnich-scene-graph` | Reads a `.fig` document's variables, resolves them, and gives layers the values they bind. |

Depend on the crate a module re-exports to take only that part.

```rust,no_run
use onnich::fig::Document;
use onnich::scene_graph::{Variables, bindings};

let file = std::fs::read("design.fig")?;
let document = Document::open(&file)?;
let (variables, _diagnostics) = Variables::read(&document)?;
for page in 0..document.index.pages.len() {
    let expansion = document.expand_page(page).expect("the page exists");
    let properties = document.properties(&expansion)?;
    for layer in bindings::bound_values(&document, &expansion, &properties, &variables)? {
        let mut fields = (*properties.of(layer.occurrence)?).clone();
        bindings::apply(&mut fields, &layer.values);
        println!("{:?}", fields.name());
    }
}
# Ok::<(), Box<dyn std::error::Error>>(())
```

## License

MIT
