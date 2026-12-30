#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use confield_core::commands::AppState;
use confield_core::run_self_test;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{DragDropEvent, Manager, WindowEvent};

fn main() {
    if std::env::args().any(|a| a == "--self-test") {
        match run_self_test() {
            Ok(report) => {
                println!("{}", serde_json::to_string(&report).unwrap_or_else(|_| "{}".into()));
                std::process::exit(0);
            }
            Err(e) => {
                eprintln!("SELF_TEST_FAILED: {e}");
                std::process::exit(1);
            }
        }
    }

    let app_state = match AppState::init() {
        Ok(s) => s,
        Err(e) => {
            eprintln!("ConField startup error: {e}");
            std::process::exit(1);
        }
    };

    tauri::Builder::default()
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![confield_core::commands::desk])
        .setup(|app| {
            let new_proj = MenuItemBuilder::with_id("newProject", "New Project")
                .accelerator("CmdOrCtrl+Shift+N")
                .build(app)?;
            let new_doc = MenuItemBuilder::with_id("newDoc", "New Draft")
                .accelerator("CmdOrCtrl+N")
                .build(app)?;
            let import_item = MenuItemBuilder::with_id("import", "Import Sources")
                .accelerator("CmdOrCtrl+I")
                .build(app)?;
            let save_item = MenuItemBuilder::with_id("version", "Save")
                .accelerator("CmdOrCtrl+S")
                .build(app)?;
            let export_item = MenuItemBuilder::with_id("export", "Export")
                .accelerator("CmdOrCtrl+E")
                .build(app)?;

            let file_menu = SubmenuBuilder::new(app, "File")
                .item(&new_proj)
                .item(&new_doc)
                .item(&import_item)
                .item(&save_item)
                .item(&export_item)
                .separator()
                .item(&PredefinedMenuItem::close_window(app, None)?)
                .build()?;

            let edit_menu = SubmenuBuilder::new(app, "Edit")
                .item(&PredefinedMenuItem::undo(app, None)?)
                .item(&PredefinedMenuItem::redo(app, None)?)
                .separator()
                .item(&PredefinedMenuItem::cut(app, None)?)
                .item(&PredefinedMenuItem::copy(app, None)?)
                .item(&PredefinedMenuItem::paste(app, None)?)
                .item(&PredefinedMenuItem::select_all(app, None)?)
                .build()?;

            let menu = MenuBuilder::new(app)
                .item(&file_menu)
                .item(&edit_menu)
                .build()?;
            app.set_menu(menu)?;

            app.on_menu_event(|app_handle, event| {
                let id = event.id().as_ref();
                if ["newProject", "newDoc", "import", "version", "export"].contains(&id) {
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let _ = win.eval(&format!("window.menuAction?.('{id}')"));
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::DragDrop(ev) => {
                if let Some(web) = window.app_handle().get_webview_window(window.label()) {
                    match ev {
                        DragDropEvent::Enter { paths, .. } => {
                            if !paths.is_empty() {
                                let _ = web.eval("window.fileHover?.(true)");
                            }
                        }
                        DragDropEvent::Leave => {
                            let _ = web.eval("window.fileHover?.(false)");
                        }
                        DragDropEvent::Drop { paths, .. } => {
                            let _ = web.eval("window.fileHover?.(false)");
                            if !paths.is_empty() {
                                let st = window.app_handle().state::<AppState>();
                                st.receive_dropped_files(&web, paths.clone(), None);
                            }
                        }
                        _ => {}
                    }
                }
            }
            WindowEvent::CloseRequested { .. } => {
                let st = window.app_handle().state::<AppState>();
                if let Some(mut b) = st.batch.lock().unwrap().take() {
                    b.discard();
                }
                st.discard_preview();
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("error while running ConField Rust application");
}
