// The build stages these modules directly from the desktop application's checkout.
#[allow(dead_code)]
mod document;
#[allow(dead_code)]
mod registry;
#[allow(dead_code)]
mod webgal {
    pub mod parser;
    pub mod resource_paths;
    pub mod serializer;
    pub mod types;
}

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cell::RefCell;
use std::io::{Cursor, Read, Write};

type Result<T> = std::result::Result<T, Error>;
#[allow(dead_code)]
enum Error {
    Invalid(String),
}

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn input_buffer(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|input| {
        input.resize(len, 0);
        input.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn output_buffer() -> *const u8 {
    OUTPUT.with_borrow(|output| output.as_ptr())
}

#[derive(Deserialize)]
struct FileEntry {
    path: String,
    data: String,
}

#[derive(Serialize)]
struct Reply {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    value: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

fn archive_read(bytes: &[u8]) -> std::result::Result<Vec<FileEntry>, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
    let mut total = 0_u64;
    let mut files = Vec::new();
    if archive.len() > 4000 {
        return Err("The archive contains too many entries".into());
    }
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|e| e.to_string())?;
        if !entry.is_file() || entry.is_symlink() {
            continue;
        }
        let path = entry
            .enclosed_name()
            .and_then(|path| path.to_str().map(str::to_owned))
            .ok_or("Invalid archive path")?;
        let remaining = 80 * 1024 * 1024 - total;
        if entry.size() > remaining {
            return Err("The extracted project exceeds 80 MB".into());
        }
        let mut bytes = Vec::new();
        (&mut entry)
            .take(remaining + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        total += bytes.len() as u64;
        if total > 80 * 1024 * 1024 {
            return Err("The extracted project exceeds 80 MB".into());
        }
        files.push(FileEntry {
            path,
            data: STANDARD.encode(bytes),
        });
    }
    Ok(files)
}

fn archive_write(files: Vec<FileEntry>) -> std::result::Result<Vec<u8>, String> {
    let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    for file in files {
        archive
            .start_file(file.path, options)
            .map_err(|e| e.to_string())?;
        let data = STANDARD.decode(file.data).map_err(|e| e.to_string())?;
        archive.write_all(&data).map_err(|e| e.to_string())?;
    }
    archive
        .finish()
        .map(Cursor::into_inner)
        .map_err(|e| e.to_string())
}

fn run_command(operation: u32, bytes: &[u8]) -> std::result::Result<Value, String> {
    match operation {
        0 => {
            let text = std::str::from_utf8(bytes).map_err(|e| e.to_string())?;
            serde_json::to_value(webgal::parser::parse_script(text)).map_err(|e| e.to_string())
        }
        1 => {
            let nodes: Vec<webgal::types::WebGalNode> =
                serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
            Ok(Value::String(webgal::serializer::serialize_script(&nodes)))
        }
        2 => archive_read(bytes).map(|files| {
            Value::Array(
                files
                    .into_iter()
                    .map(|file| serde_json::json!([file.path, file.data]))
                    .collect(),
            )
        }),
        3 => {
            let files = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
            archive_write(files).map(|bytes| Value::String(STANDARD.encode(bytes)))
        }
        4 => serde_json::to_value(registry::catalog()).map_err(|e| e.to_string()),
        _ => Err("Unknown browser core operation".into()),
    }
}

#[no_mangle]
pub extern "C" fn invoke(operation: u32) -> usize {
    let reply = INPUT.with_borrow(|input| match run_command(operation, input) {
        Ok(value) => Reply {
            ok: true,
            value: Some(value),
            error: None,
        },
        Err(error) => Reply {
            ok: false,
            value: None,
            error: Some(error),
        },
    });
    OUTPUT.with_borrow_mut(|output| {
        *output = serde_json::to_vec(&reply).expect("reply contains JSON values");
        output.len()
    })
}
