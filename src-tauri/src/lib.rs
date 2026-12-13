mod account;
mod agent_run;
mod ai_model;
mod analytics;
mod apt_update;
mod archive;
mod attachments;
mod background;
mod background_agent;
mod backup;
#[cfg(test)]
mod bindings;
mod bots;
mod business;
mod cache;
mod call_recording;
mod calls;
mod catalog;
mod chats;
mod cli_server;
mod cloudflare;
mod cloudflare_install;
mod command_tree;
mod commands;
mod community;
mod compat;
mod config_repair;
mod conversation;
mod crm_board;
mod crm_owner;
mod deep_link;
mod described;
mod digest_book;
mod digest_editors;
mod digest_routes;
mod digest_schedule;
mod digests;
#[cfg(target_os = "linux")]
mod dock_badge;
mod documents;
mod drive_folders;
mod enrichment;
mod error;
mod funnel_helper;
mod groups;
mod host_open;
mod install;
#[cfg(test)]
mod install_e2e;
mod local_only;
mod log;
mod mail_agent;
mod mail_inbox;
mod mail_rules;
mod mcp;
mod mcp_server;
mod meetings;
mod memo_cli;
mod memory;
mod memory_add;
mod memory_edit;
mod memory_preview;
mod memory_review;
mod names;
mod node;
mod notes_setup;
mod notifications;
mod npm_prefix;
mod official;
mod organization_card;
mod own_pnpm;
mod own_risks;
mod own_scan;
#[cfg(test)]
mod own_tool_e2e;
mod own_tools;
mod owner;
mod package_update;
#[cfg(test)]
mod page_loads;
mod paths;
mod people;
mod permissions;
mod person_profile;
mod picture_reading;
mod preflight;
#[cfg(test)]
mod probe;
mod profile;
mod provenance;
mod public_address;
mod query_writer;
mod quick_search;
mod recordings;
mod records_import;
mod redact;
mod registry;
mod remote;
mod report;
mod run;
mod runs;
mod search;
mod search_harder;
mod self_test;
mod sender_bots;
mod settings;
mod setup_flow;
mod signin;
mod signin_steps;
mod skills;
mod speech;
mod storage;
mod store_recover;
mod sync;
mod sync_schedule;
mod system;
mod tailscale;
mod tailscale_install;
mod tailscale_linux;
mod task_board;
mod tasks;
mod terminal;
mod terminal_path;
mod tool_network;
mod tool_notifications;
mod tools;
mod window_size;
mod writes;
mod zoom_app;

use install::Running;
use std::sync::Arc;
use tauri::Manager;

fn listen_for_links(app: &tauri::AppHandle) {
    use tauri_plugin_deep_link::DeepLinkExt;
    // An AppImage, a moved copy and a dev build are not registered by an installer; macOS cannot register at runtime.
    #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
    if let Err(e) = app.deep_link().register_all() {
        eprintln!("[wirecat] wirecat:// links not registered: {e}");
    }
    if let Ok(Some(urls)) = app.deep_link().get_current() {
        deep_link::open(app, urls.iter().map(tauri::Url::as_str));
    }
    let handle = app.clone();
    app.deep_link().on_open_url(move |event| deep_link::open(&handle, event.urls().iter().map(tauri::Url::as_str)));
}

/// The exit code when the command line asks for the install check's self-test (`self_test.rs`), before any window.
#[must_use]
pub fn self_test() -> Option<i32> {
    self_test::from_command_line()
}

/// The exit code when another computer started the app as its server (`remote.rs`), before any window.
#[must_use]
pub fn serve() -> Option<i32> {
    remote::from_command_line()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[expect(clippy::too_many_lines, reason = "the handler list names every command, one per line")]
pub fn run() {
    // The login shell's PATH takes about half a second; read it while the window opens, not on the first page.
    std::thread::spawn(|| {
        paths::search_path();
        npm_prefix::keep_tools_on_windows_path();
        cli_server::keep();
    });
    std::thread::spawn(|| {
        node::make_app_data_private();
        cloudflare::remove_left_scratch();
    });
    std::thread::spawn(registry::keep_fresh);
    // The official tools' own descriptions, read after the window opens; the catalog uses the kept ones meanwhile.
    std::thread::spawn(described::refresh_all);
    tauri::Builder::default()
        // First, as the plugin asks: a second launch for a wirecat:// link reaches this window through it.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if quick_search::wants_open(&argv) {
                quick_search::open(app);
            } else {
                deep_link::show_window(app);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        quick_search::open(app);
                    }
                })
                .build(),
        )
        // Every launch, a restart included, opens where the owner left the window. A saved spot on a monitor that is
        // gone is ignored and the window opens centred.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_size::flags())
                .skip_initial_state("main")
                .build(),
        )
        .manage(Arc::new(Running::default()))
        .manage(deep_link::Links::default())
        .manage(quick_search::QuickSearch::default())
        .manage(memory_add::PickedFile::default())
        .manage(records_import::PickedSheet::default())
        .manage(records_import::PickedExport::default())
        .setup(|app| {
            // Without a log the app still works; it says why on stderr.
            if let Err(e) = app.path().app_log_dir().map_err(|e| e.to_string()).and_then(|dir| log::init(&dir)) {
                eprintln!("[wirecat] no log file: {e}");
            }
            if let Some(window) = app.get_webview_window("main") {
                window_size::restore(&window);
            }
            listen_for_links(app.handle());
            if quick_search::wants_open(&std::env::args().collect::<Vec<_>>()) {
                quick_search::open(app.handle());
            }
            digests::mark_running();
            // A test copy must not pass for the real app: the owner once signed their real account into one.
            if let (Some(name), Some(window)) = (system::sandbox(), app.get_webview_window("main")) {
                let _ = window.set_title(&system::sandbox_title(&name));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::community::extra_tools,
            commands::community::described_tools,
            commands::community::community_status,
            commands::community::set_community_shown,
            commands::own_tools::own_tools_status,
            commands::own_tools::set_own_tools_allowed,
            commands::own_tools::own_tool_discover,
            commands::own_tools::own_tool_risks,
            commands::own_tools::own_tool_add,
            commands::own_tools::own_tool_uninstall,
            commands::own_tools::own_tool_remove,
            commands::app::deep_link_listen,
            commands::app::open_url,
            commands::digests::digest_list,
            commands::digests::digest_show,
            commands::digests::digest_notify,
            commands::digests::digest_book,
            commands::digests::digest_save,
            commands::digests::digest_run,
            commands::digests::digest_set_scheduled,
            commands::digests::digest_remove,
            commands::digests::digest_route_choices,
            commands::digests::digest_backfill,
            commands::digests::digest_brief,
            commands::digests::digest_brief_save,
            commands::digests::digest_brief_undo,
            commands::digests::digest_brief_reset,
            commands::digests::digest_template,
            commands::digests::digest_template_save,
            commands::digests::digest_template_undo,
            commands::digests::digest_template_reset,
            commands::digests::digest_template_preview,
            commands::app::readiness,
            commands::app::sandbox,
            commands::app::report_context,
            commands::app::send_report,
            commands::app::notifications,
            commands::app::update_kind,
            commands::app::update_download_package,
            commands::app::update_package_terminal,
            commands::app::update_apt,
            commands::node::node_offer,
            commands::node::setup_node,
            commands::node::cancel_node_setup,
            commands::node::remove_node,
            commands::node::node_path,
            commands::node::set_node_path,
            commands::tools::detect_tools,
            commands::tools::latest_versions,
            commands::tools::deprecated_tools,
            commands::tools::list_profiles,
            commands::tools::diagnose,
            commands::tools::install_tool,
            commands::tools::uninstall_tool,
            commands::tools::remove_copy,
            commands::remote::remote_detect_tools,
            commands::remote::remote_list_profiles,
            commands::remote::remote_diagnose,
            commands::tools::background_status,
            commands::tools::background_run,
            commands::mail_agent::mail_agent_status,
            commands::mail_agent::mail_agent_set,
            commands::mail_agent::mail_agent_waiting,
            commands::mail_agent::background_agents,
            commands::mail_agent::background_agent_choose,
            commands::mail_agent::background_agent_acknowledge,
            commands::tools::cancel_install,
            commands::notes_setup::notes_setup_status,
            commands::notes_setup::notes_pick_folder,
            commands::notes_setup::notes_folder_add,
            commands::notes_setup::notes_folder_remove,
            commands::notes_setup::notes_sync,
            commands::notes_setup::notes_model_download,
            commands::notes_setup::notes_model_stop,
            commands::enrichment::enrichment_status,
            commands::enrichment::enrichment_preview,
            commands::enrichment::enrichment_on,
            commands::enrichment::enrichment_off,
            commands::enrichment::enrichment_key_set,
            commands::enrichment::enrichment_key_remove,
            commands::notes_setup::notes_model_use,
            commands::tools::config_repair,
            commands::tools::account_sign_out,
            commands::tools::account_remove_supported,
            commands::tools::tool_network,
            commands::tools::account_remove_plan,
            commands::tools::account_remove,
            commands::tools::account_rename_supported,
            commands::tools::account_rename,
            commands::tools::open_setup,
            commands::storage::storage_report,
            commands::records::records_types,
            commands::records::records_template_save,
            commands::records::records_pick_file,
            commands::records::records_run,
            commands::records::records_pick_export,
            commands::records::records_run_export,
            commands::storage::clear_storage,
            commands::storage::open_folder,
            commands::store::store_info,
            commands::store::store_compat,
            commands::store::store_preflight,
            commands::store::store_tables,
            commands::store::store_check,
            commands::store::store_recover,
            commands::store::store_recover_step,
            commands::store::store_backup,
            commands::store::cancel_store_backup,
            commands::store::list_backups,
            commands::store::open_backups,
            commands::store::store_reset_preview,
            commands::store::store_reset,
            commands::agents::run_agent,
            commands::agents::detect_agents,
            commands::agents::skill_status,
            commands::agents::skill_install,
            commands::agents::skill_show,
            commands::agents::terminal_reach,
            commands::agents::fix_terminal_path,
            commands::agents::terminal_shells,
            commands::agents::use_terminal_shell,
            commands::agents::agent_chats,
            commands::agents::mcp_registrations,
            commands::agents::mcp_remove,
            commands::tailscale::tailscale_status,
            commands::tailscale::tailscale_download,
            commands::tailscale::tailscale_terminal,
            commands::tailscale::tailscale_login,
            commands::tailscale::tailscale_stop,
            commands::tailscale::tailscale_funnel_open,
            commands::tailscale::tailscale_funnel_close,
            commands::tailscale::tailscale_funnels,
            commands::tailscale::funnel_helper_status,
            commands::tailscale::funnel_helper_start,
            commands::tailscale::funnel_helper_open,
            commands::cloudflare::cloudflare_status,
            commands::cloudflare::cloudflare_install,
            commands::cloudflare::cloudflare_login,
            commands::cloudflare::cloudflare_stop,
            commands::cloudflare::cloudflare_create,
            commands::cloudflare::cloudflare_tunnel_open,
            commands::cloudflare::cloudflare_tunnel_close,
            commands::cloudflare::cloudflare_routes,
            commands::mcp_server::mcp_server_status,
            commands::mcp_server::mcp_server_start,
            commands::mcp_server::mcp_server_stop,
            commands::mcp_server::mcp_server_revoke,
            commands::mcp_server::mcp_server_oauth,
            commands::mcp_server::mcp_server_public,
            commands::mcp_server::mcp_server_config,
            commands::tasks::task_claims,
            commands::tasks::task_release,
            commands::tasks::task_list,
            commands::tasks::task_chats,
            commands::clients::clients_read,
            commands::clients::clients_move,
            commands::clients::clients_calls,
            commands::clients::call_open,
            commands::clients::clients_scope,
            commands::clients::clients_scope_set,
            commands::clients::clients_map_set,
            commands::clients::clients_map_confirm,
            commands::clients::clients_map_suggest,
            commands::clients::clients_base_edit,
            commands::tasks::task_counts,
            commands::tasks::task_show,
            commands::tasks::task_history,
            commands::tasks::task_create,
            commands::tasks::task_update,
            commands::tasks::task_move,
            commands::tasks::task_assign,
            commands::tasks::task_comments,
            commands::tasks::task_comment_add,
            commands::tasks::people_named,
            commands::tasks::people_search,
            commands::tasks::person_add,
            commands::tasks::project_list,
            commands::groups::groups_read,
            commands::groups::groups_add,
            commands::groups::groups_remove,
            commands::groups::groups_move,
            commands::groups::groups_scope,
            commands::memory::memory_read,
            commands::memory::conversation_read,
            commands::memory::memory_sources,
            commands::memory::memory_confirm,
            commands::memory::memory_finding_edit,
            commands::memory::memory_discard,
            commands::memory::memory_correct,
            commands::memory::memory_relation_edit,
            commands::memory::memory_relation_remove,
            commands::memory::memory_role_add,
            commands::memory::memory_relations_decide,
            commands::memory::memory_file_preview,
            commands::memory::memory_link_preview,
            commands::memory::memory_forget,
            commands::memory::memory_source_context,
            commands::memory::memory_open_source,
            commands::people::people_read,
            commands::documents::documents_read,
            commands::documents::documents_list,
            commands::documents::documents_show,
            commands::documents::documents_reveal,
            commands::meetings::meetings_list,
            commands::meetings::meetings_show,
            commands::meetings::meeting_find,
            commands::meetings::meeting_recording_read,
            commands::meetings::meeting_recording_open,
            commands::people::people_split_decide,
            commands::people::people_doubts,
            commands::people::people_keep,
            commands::people::people_test_data,
            commands::people::people_test_people,
            commands::people::people_contact,
            commands::people::people_kinds,
            commands::people::sender_bots_page,
            commands::people::sender_bot_show,
            commands::people::people_page,
            commands::people::people_show,
            commands::people::people_decide,
            commands::people::people_resolve,
            commands::people::people_one_company,
            commands::people::people_merge,
            commands::people::people_unlink,
            commands::people::people_unmerge,
            commands::people::people_check,
            commands::people::people_add,
            commands::people::people_find,
            commands::organization_card::organization_card,
            commands::business::companies_list,
            commands::business::company_page,
            commands::business::company_unmerge,
            commands::business::person_business,
            commands::business::relation_act,
            commands::owner::owner_read,
            commands::owner::owner_update,
            commands::owner::owner_company_add,
            commands::owner::owner_company_update,
            commands::owner::owner_company_rename,
            commands::owner::owner_organizations_find,
            commands::owner::owner_files_add,
            commands::owner::owner_file_remove,
            commands::owner::owner_folder_add,
            commands::owner::owner_folder_read,
            commands::person_profile::people_profile,
            commands::memory::memory_review_show,
            commands::memory::memory_review_decide,
            commands::memory::memory_pick_file,
            commands::memory::memory_show,
            commands::memory::memory_source_add,
            commands::memory::memory_source_show,
            commands::memory::memory_mentions,
            commands::memory::memory_source_suggest,
            commands::memory::memory_readers,
            commands::memory::memory_reader_choose,
            commands::ai_model::ai_model_show,
            commands::ai_model::ai_model_set,
            commands::ai_model::ai_model_off,
            commands::ai_model::ai_model_check,
            commands::ai_model::ai_model_list,
            commands::ai_model::local_only_status,
            commands::ai_model::local_only_set,
            commands::ai_model::picture_reading_status,
            commands::ai_model::picture_reading_set,
            commands::recordings::speech_status,
            commands::recordings::speech_set,
            commands::recordings::speech_unset,
            commands::recordings::speech_key_set,
            commands::recordings::speech_key_remove,
            commands::recordings::recordings_status,
            commands::recordings::recordings_switch,
            commands::recordings::recordings_list,
            commands::recordings::recordings_show,
            commands::recordings::recordings_retry,
            commands::recordings::recordings_decide,
            commands::recordings::recording_rules,
            commands::recordings::recording_rule_show,
            commands::recordings::recording_rule_save,
            commands::recordings::recording_rule_enable,
            commands::recordings::recording_rule_delete,
            commands::recordings::recording_rule_test,
            commands::recordings::recording_prompts,
            commands::recordings::recording_prompt_show,
            commands::recordings::recording_prompt_save,
            commands::tool_notifications::tool_notifications_unread,
            commands::tool_notifications::tool_notifications_list,
            commands::tool_notifications::tool_notifications_mark_read,
            commands::tool_notifications::tool_notifications_retry,
            commands::tool_notifications::tool_notification_notify,
            commands::tool_notifications::tool_notification_rules,
            commands::tool_notifications::tool_notification_rule_show,
            commands::tool_notifications::tool_notification_rule_save,
            commands::tool_notifications::tool_notification_rule_enable,
            commands::tool_notifications::tool_notification_rule_delete,
            commands::tool_notifications::tool_notification_rule_test,
            commands::memory::picture_read,
            commands::memory::attachment_open,
            commands::search::list_runs,
            commands::search::search_store,
            commands::quick_search::quick_search,
            commands::quick_search::quick_people,
            commands::quick_search::quick_search_listen,
            commands::quick_search::global_shortcut_set,
            commands::search::message_stats,
            commands::search::analytics_aggregate,
            commands::search::search_context,
            commands::search_harder::search_harder_status,
            commands::search_harder::search_harder_preview,
            commands::search_harder::search_harder_on,
            commands::search_harder::search_harder_off,
            commands::search_harder::search_harder_run,
            commands::search::search_draft,
            commands::search::search_values,
            commands::search::show_run,
            commands::settings::settings_show,
            commands::settings::settings_set,
            commands::settings::settings_unset,
            commands::settings::permissions_show,
            commands::settings::writes_show,
            commands::settings::writes_set,
            commands::signin::sign_in,
            commands::signin::bot_sign_in,
            commands::signin::list_bots,
            commands::signin::check_bots,
            commands::signin::remove_bot,
            commands::signin::sign_in_answer,
            commands::signin::sign_in_on_portal,
            commands::signin::sign_in_access,
            commands::signin::setup_show,
            commands::signin::setup_check,
            commands::signin::setup_apply,
            commands::signin::setup_pick_path,
            commands::signin::sign_in_stop,
            commands::setup_extras::zoom_app_setup,
            commands::setup_extras::drive_folders_browse,
            commands::setup_extras::drive_folder_add,
            commands::setup_extras::drive_folders_chosen,
            commands::setup_extras::crm_owners_list,
            commands::setup_extras::crm_owner_show,
            commands::setup_extras::crm_owner_set,
            commands::setup_extras::drive_folder_remove,
            commands::setup_extras::drive_transcripts_find,
            commands::setup_extras::mail_rules_list,
            commands::mail_inbox::mail_inbox_list,
            commands::mail_inbox::mail_inbox_run,
            commands::mail_inbox::mail_inbox_schedule_status,
            commands::mail_inbox::mail_inbox_schedule_set,
            commands::sync::sync_run,
            commands::sync::sync_stop,
            commands::sync::sync_last,
            commands::sync::sync_schedule_status,
            commands::sync::sync_schedule_set,
            commands::sync::sync_schedule_test,
            commands::app::autostart_status,
            commands::app::autostart_set,
            commands::app::dock_badge
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                digests::unmark_running();
                #[cfg(target_os = "linux")]
                let _ = dock_badge::set(0);
                cli_server::stop_all();
            }
        });
}
