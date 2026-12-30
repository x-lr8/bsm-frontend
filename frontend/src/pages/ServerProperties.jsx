import WorldSettings from "../features/worlds/WorldSettings";
import DraftConflictNotice from "../components/DraftConflictNotice";
import { callOperation } from "../api/operations";
import { useEditableDraft } from "../app/useEditableDraft";
import QueryStatus from "../components/QueryStatus";
import { queryKeys } from "../app/queryKeys";
import { useResourceQuery, useResourceMutation } from "../app/resourceQueries";
import Modal from "../components/Modal";
import React, { useMemo, useState } from "react";
import { useServer } from "../contexts/ServerContext";
import { useToast } from "../contexts/ToastContext";

import {
  Save,
  RefreshCw,
  ArrowRight,
  Search,
  ChevronDown,
  ChevronUp,
  FileText,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Light as SyntaxHighlighter } from "react-syntax-highlighter";
import propertiesLang from "react-syntax-highlighter/dist/esm/languages/hljs/properties";
import atomOneDark from "react-syntax-highlighter/dist/esm/styles/hljs/atom-one-dark";
SyntaxHighlighter.registerLanguage("properties", propertiesLang);

// Categorize common properties for better organization
const PROPERTY_GROUPS = {
  Basic: [
    "server-name",
    "gamemode",
    "difficulty",
    "allow-cheats",
    "max-players",
    "online-mode",
    "allow-list",
    "level-name",
  ],
  World: [
    "level-seed",
    "default-player-permission-level",
    "texturepack-required",
    "view-distance",
    "tick-distance",
    "client-side-chunk-generation-enabled",
    "server-build-radius-ratio",
    "disable-player-interaction",
    "persistent-ticking-area-max-count",
    "persistent-ticking-area-max-chunks",
    "transient-ticking-area-max-chunks",
  ],
  Network: [
    "server-port",
    "server-portv6",
    "server-ip",
    "server-public-ip",
    "server-udp-ports",
    "transport",
    "enable-lan-visibility",
    "compression-threshold",
    "compression-algorithm",
    "block-network-ids-are-hashes",
  ],
  "Anti-Cheat & Authority": [
    "server-authoritative-movement-strict",
    "server-authoritative-dismount-strict",
    "server-authoritative-entity-interactions-strict",
    "server-authoritative-entity-attack-request-validation",
    "server-authoritative-entity-attack-range-validation",
    "server-authoritative-entity-attack-range-tolerance",
    "player-position-acceptance-threshold",
    "player-movement-action-direction-threshold",
    "server-authoritative-block-breaking-pick-range-scalar",
  ],
  Advanced: [
    "content-log-file-enabled",
    "content-log-console-output-enabled",
    "content-log-level",
    "max-threads",
    "player-idle-timeout",
    "force-gamemode",
    "chat-restriction",
    "disable-persona",
    "disable-custom-skins",
    "allow-outbound-script-debugging",
    "allow-inbound-script-debugging",
    "script-debugger-auto-attach",
    "enable-profiler",
    "allow-player-joining",
    "server-performance-warning-threshold-ms",
    "server-performance-warning-cooldown-minutes",
    "force-inbound-debug-port",
    "script-debugger-listen-address",
    "script-debugger-auto-attach-connect-address",
    "script-debugger-auto-attach-timeout",
    "script-debugger-passcode",
    "script-watchdog-enable",
    "script-watchdog-enable-exception-handling",
    "script-watchdog-enable-shutdown",
    "script-watchdog-hang-exception",
    "script-watchdog-hang-threshold",
    "script-watchdog-spike-threshold",
    "script-watchdog-slow-threshold",
    "script-watchdog-memory-warning",
    "script-watchdog-memory-limit",
    "script-watchdog-timeout",
    "diagnostics-capture-auto-start",
    "diagnostics-capture-max-files",
    "diagnostics-capture-max-file-size",
    "disable-client-vibrant-visuals",
    "sentry-rate-limit-window",
    "sentry-max-events-per-window",
    "enable-editor-network-metrics",
    "convert-world-to-editor-project",
  ],
};
const EMPTY_PROPERTIES = [];

// Suggestions are not effective settings. Only explicit configuration enters the draft.
const INITIAL_VALUES = {
  "server-portv6": "19133",
  transport: "raknet",
  gamemode: "survival",
  difficulty: "normal",
  "default-player-permission-level": "member",
  "content-log-level": "info",
  "compression-algorithm": "zlib",
  "chat-restriction": "None",
  "script-debugger-auto-attach": "disabled",
  "allow-cheats": "false",
  "online-mode": "true",
  "allow-list": "false",
  "texturepack-required": "false",
  "content-log-file-enabled": "false",
  "content-log-console-output-enabled": "false",
  "force-gamemode": "false",
  "enable-lan-visibility": "true",
  "server-authoritative-movement-strict": "false",
  "server-authoritative-dismount-strict": "false",
  "server-authoritative-entity-interactions-strict": "false",
  "disable-player-interaction": "false",
  "client-side-chunk-generation-enabled": "true",
  "block-network-ids-are-hashes": "true",
  "disable-persona": "false",
  "disable-custom-skins": "false",
  "allow-outbound-script-debugging": "false",
  "allow-inbound-script-debugging": "false",
  "enable-profiler": "true",
  "allow-player-joining": "true",
  "script-watchdog-enable": "true",
  "script-watchdog-enable-exception-handling": "true",
  "script-watchdog-enable-shutdown": "true",
  "script-watchdog-hang-exception": "true",
  "diagnostics-capture-auto-start": "false",
  "disable-client-vibrant-visuals": "true",
  "enable-editor-network-metrics": "true",
  "convert-world-to-editor-project": "false",
};

function availableProperties(properties, rawContent) {
  const known = new Map(
    Object.values(PROPERTY_GROUPS)
      .flat()
      .map((key) => [key, INITIAL_VALUES[key] ?? ""]),
  );
  for (const line of rawContent.split(/\r?\n/)) {
    const match = line.match(/^\s*#\s*([a-z][a-z0-9-]*)\s*=(.*)$/i);
    if (match) known.set(match[1], match[2].trim());
  }
  for (const prop of properties) known.delete(prop.key);
  return [
    ...properties,
    ...Array.from(known, ([key, value]) => ({ key, value, missing: true })),
  ].sort((a, b) => a.key.localeCompare(b.key));
}
const ServerProperties = () => {
  const { selectedServer, selectedServerDisplayName } = useServer();
  const resourceQuery = useResourceQuery("properties", selectedServer);
  const draftData = useMemo(
    () =>
      resourceQuery.data?.properties
        ? Object.entries(resourceQuery.data.properties)
            .map(([key, value]) => ({ key, value: String(value) }))
            .sort((a, b) => a.key.localeCompare(b.key))
        : undefined,
    [resourceQuery.data],
  );
  const draft = useEditableDraft(
    `server-properties:${selectedServer ?? ""}`,
    draftData,
    EMPTY_PROPERTIES,
  );
  const {
    value: properties,
    setValue: setProperties,
    savedSnapshot,
    markSaved,
  } = draft;
  const loading = resourceQuery.isFetching;
  const [searchTerm, setSearchTerm] = useState("");
  const [showAllFields, setShowAllFields] = useState(false);
  const [showRawModal, setShowRawModal] = useState(false);
  const rawQuery = useResourceQuery("rawProperties", selectedServer, {
    enabled: showRawModal,
  });
  const rawContent = rawQuery.data?.raw_content ?? "";
  const { addToast } = useToast();
  const write = useResourceMutation(
    ({ id, options }, { session }) =>
      callOperation(id, { ...options, session }),
    [queryKeys.serverProperties(selectedServer)],
  );
  /** @type {typeof callOperation} */
  const writeOperation = (id, ...args) =>
    write.mutateAsync({ id, options: args[0] });

  const saving = write.isPending;

  const location = useLocation();
  const navigate = useNavigate();
  const setupFlow = location.state?.setupFlow;

  // Custom Property State
  const [newPropKey, setNewPropKey] = useState("");
  const [newPropValue, setNewPropValue] = useState("");

  // Collapsible state for sections
  const [collapsedSections, setCollapsedSections] = useState({});

  const handleRefresh = async () => {
    const success = await draft.refresh(async () => {
      const result = await resourceQuery.refetch();
      return {
        ...result,
        data: result.data?.properties
          ? Object.entries(result.data.properties)
              .map(([key, value]) => ({ key, value: String(value) }))
              .sort((a, b) => a.key.localeCompare(b.key))
          : undefined,
      };
    });
    if (success) {
      addToast("Properties refreshed", "success");
    }
  };
  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedServer) return;
    if (saving || draft.conflicted) return;

    const propsObj = properties.reduce((acc, curr) => {
      if (curr.key !== "level-name") acc[curr.key] = curr.value;
      return acc;
    }, {});
    try {
      await writeOperation("set_properties", {
        path: { server_name: selectedServer },
        body: {
          properties: propsObj,
        },
      });
      markSaved(properties);
      addToast("Server properties saved successfully.", "success");
      if (setupFlow) {
        navigate("/access-control", {
          state: {
            setupFlow: true,
            tab: "allowlist",
          },
        });
      }
    } catch (error) {
      addToast(error.message || "Failed to save properties.", "error");
    }
  };
  const handleChange = (key, newValue) => {
    setProperties((prev) =>
      prev.map((p) =>
        p.key === key
          ? {
              ...p,
              value: newValue,
            }
          : p,
      ),
    );
  };
  const toggleSection = (section) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };
  const handleAddCustomProperty = (e) => {
    e.preventDefault();
    if (!newPropKey.trim()) {
      addToast("Property key cannot be empty.", "error");
      return;
    }
    if (newPropKey.trim() === "level-name") {
      addToast("Use World settings to change the active world.", "warning");
      return;
    }
    const exists = properties.some((p) => p.key === newPropKey.trim());
    if (exists) {
      addToast(`Property '${newPropKey}' already exists.`, "warning");
      return;
    }
    setProperties((prev) => [
      ...prev,
      {
        key: newPropKey.trim(),
        value: newPropValue,
      },
    ]);
    setNewPropKey("");
    setNewPropValue("");
    addToast(`Added property '${newPropKey}'. Click Save to apply.`, "info");
  };

  const configureProperty = (prop) => {
    setProperties((prev) =>
      prev.some((p) => p.key === prop.key)
        ? prev
        : [...prev, { key: prop.key, value: prop.value }].sort((a, b) =>
            a.key.localeCompare(b.key),
          ),
    );
  };

  const displayedProperties = useMemo(
    () =>
      showAllFields
        ? availableProperties(properties, resourceQuery.data?.raw_content ?? "")
        : properties,
    [showAllFields, properties, resourceQuery.data?.raw_content],
  );

  // Group properties based on PROPERTY_GROUPS and filter by searchTerm
  const groupedProperties = useMemo(() => {
    // Initialize groups defensively
    const groups = {
      Other: [],
    };
    Object.keys(PROPERTY_GROUPS).forEach((key) => {
      groups[key] = [];
    });
    const lowerSearch = searchTerm.toLowerCase();
    displayedProperties.forEach((prop) => {
      if (!prop.key.toLowerCase().includes(lowerSearch)) return;
      let placed = false;
      for (const [groupName, keys] of Object.entries(PROPERTY_GROUPS)) {
        if (keys.includes(prop.key)) {
          if (!groups[groupName]) groups[groupName] = []; // Defensive init
          groups[groupName].push(prop);
          placed = true;
          break;
        }
      }
      if (!placed) {
        groups.Other.push(prop);
      }
    });
    return groups;
  }, [displayedProperties, searchTerm]);
  const renderInput = (prop) => {
    if (prop.key === "level-name") {
      return (
        <>
          <input
            className="form-input"
            value={prop.missing ? "Bedrock level" : prop.value}
            readOnly
            aria-label="level-name"
          />
          <p className="form-help-text">
            Select, create or rename through World settings below.
          </p>
        </>
      );
    }
    if (prop.missing) {
      return (
        <>
          <span className="form-label">
            Not configured
            {prop.value && prop.key !== "script-debugger-passcode"
              ? ` (suggested: ${prop.value})`
              : ""}
          </span>
          <button
            type="button"
            className="action-button secondary"
            aria-label={`Configure ${prop.key}`}
            onClick={() => configureProperty(prop)}
          >
            Configure
          </button>
        </>
      );
    }
    const key = prop.key;
    const value = prop.value;

    // Determine field type based on key or value
    const isBoolean =
      [
        "allow-cheats",
        "online-mode",
        "allow-list",
        "texturepack-required",
        "content-log-file-enabled",
        "content-log-console-output-enabled",
        "force-gamemode",
        "enable-lan-visibility",
        "server-authoritative-movement-strict",
        "server-authoritative-dismount-strict",
        "server-authoritative-entity-interactions-strict",
        "disable-player-interaction",
        "client-side-chunk-generation-enabled",
        "block-network-ids-are-hashes",
        "disable-persona",
        "disable-custom-skins",
        "allow-outbound-script-debugging",
        "allow-inbound-script-debugging",
        "enable-profiler",
        "allow-player-joining",
        "script-watchdog-enable",
        "script-watchdog-enable-exception-handling",
        "script-watchdog-enable-shutdown",
        "script-watchdog-hang-exception",
        "diagnostics-capture-auto-start",
        "disable-client-vibrant-visuals",
        "enable-editor-network-metrics",
        "convert-world-to-editor-project",
      ].includes(key) ||
      value === "true" ||
      value === "false";
    if (isBoolean) {
      const isChecked = value === "true";
      return (
        <div
          className="switch-wrapper"
          style={{
            marginTop: "calc(5px * var(--bsm-spacing-scale))",
          }}
        >
          <label className="switch" htmlFor={key}>
            <input
              type="checkbox"
              id={key}
              checked={isChecked}
              onChange={(e) =>
                handleChange(key, e.target.checked ? "true" : "false")
              }
            />
            <span className="slider round"></span>
          </label>
          <label className="switch-label-text" htmlFor={key}>
            {value}
          </label>
        </div>
      );
    }
    if (key === "transport") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="raknet">raknet</option>
          <option value="nethernet">nethernet</option>
        </select>
      );
    }
    if (key === "content-log-level") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="error">error</option>
          <option value="warning">warning</option>
          <option value="info">info</option>
          <option value="verbose">verbose</option>
        </select>
      );
    }
    if (key === "compression-algorithm") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="zlib">zlib</option>
          <option value="snappy">snappy</option>
        </select>
      );
    }
    if (key === "chat-restriction") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="None">None</option>
          <option value="Dropped">Dropped</option>
          <option value="Disabled">Disabled</option>
        </select>
      );
    }
    if (key === "script-debugger-auto-attach") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="disabled">disabled</option>
          <option value="connect">connect</option>
          <option value="listen">listen</option>
        </select>
      );
    }

    // specific enums
    if (key === "gamemode") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="survival">survival</option>
          <option value="creative">creative</option>
          <option value="adventure">adventure</option>
        </select>
      );
    }
    if (key === "difficulty") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="peaceful">peaceful</option>
          <option value="easy">easy</option>
          <option value="normal">normal</option>
          <option value="hard">hard</option>
        </select>
      );
    }
    if (key === "default-player-permission-level") {
      return (
        <select
          id={key}
          className="form-input"
          value={value}
          onChange={(e) => handleChange(key, e.target.value)}
        >
          <option value="visitor">visitor</option>
          <option value="member">member</option>
          <option value="operator">operator</option>
        </select>
      );
    }

    // Default text input
    return (
      <input
        type={key === "script-debugger-passcode" ? "password" : "text"}
        id={key}
        className="form-input"
        value={value}
        onChange={(e) => handleChange(key, e.target.value)}
      />
    );
  };
  if (!selectedServer) {
    return (
      <div className="container">
        <div
          className="message-box message-warning"
          style={{
            textAlign: "center",
            marginTop: "calc(50px * var(--bsm-spacing-scale))",
            padding: "calc(20px * var(--bsm-spacing-scale))",
            border: "1px solid orange",
            color: "orange",
          }}
        >
          Please select a server to configure properties.
        </div>
      </div>
    );
  }
  return (
    <div className="container">
      <QueryStatus query={resourceQuery} />
      <DraftConflictNotice draft={draft} />
      <div
        className="header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "calc(20px * var(--bsm-spacing-scale))",
        }}
      >
        <h1>
          Server Properties: {selectedServerDisplayName || selectedServer}
        </h1>
        <div
          style={{
            display: "flex",
            gap: "calc(10px * var(--bsm-spacing-scale))",
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            className="action-button secondary"
            aria-pressed={showAllFields}
            onClick={() => setShowAllFields((previous) => !previous)}
            disabled={loading || saving}
          >
            {showAllFields ? "Show Configured Only" : "Show All Fields"}
          </button>
          {!setupFlow && (
            <button
              className="action-button secondary"
              onClick={handleRefresh}
              disabled={loading || saving}
              title="Reload properties"
              type="button"
            >
              <RefreshCw
                size={16}
                style={{
                  marginRight: "calc(5px * var(--bsm-spacing-scale))",
                }}
                className={loading ? "spin" : ""}
              />{" "}
              Refresh
            </button>
          )}
          <button
            className="action-button secondary"
            onClick={() => setShowRawModal(true)}
            title="View Properties File"
            type="button"
          >
            <FileText
              size={16}
              style={{
                marginRight: "calc(5px * var(--bsm-spacing-scale))",
              }}
            />{" "}
            View File
          </button>
          <button
            className="action-button"
            form="server-properties-form"
            disabled={loading || saving || draft.conflicted}
            type="submit"
          >
            {setupFlow ? (
              <>
                Save & Continue{" "}
                <ArrowRight
                  size={16}
                  style={{
                    marginLeft: "calc(5px * var(--bsm-spacing-scale))",
                  }}
                />
              </>
            ) : (
              <>
                <Save
                  size={16}
                  style={{
                    marginRight: "calc(5px * var(--bsm-spacing-scale))",
                  }}
                />{" "}
                Save Changes
              </>
            )}
          </button>
        </div>
      </div>

      {setupFlow && (
        <div
          className="message-box message-info"
          style={{
            marginBottom: "calc(20px * var(--bsm-spacing-scale))",
          }}
        >
          <strong>Setup Wizard (Step 1/5):</strong> Configure your server
          properties below.
        </div>
      )}

      {savedSnapshot !== null &&
        savedSnapshot !== JSON.stringify(properties) && (
          <p className="save-state" role="status">
            Unsaved changes
          </p>
        )}
      {showAllFields && (
        <p role="status">
          Showing known and commented-out properties. Configure an unset field
          to edit it; nothing is added to the file until you save.
        </p>
      )}
      {/* Search Bar */}
      <div
        style={{
          marginBottom: "calc(20px * var(--bsm-spacing-scale))",
          position: "relative",
        }}
      >
        <Search
          size={18}
          style={{
            position: "absolute",
            left: "10px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--text-color-secondary)",
          }}
        />
        <input
          type="text"
          placeholder="Filter properties..."
          aria-label="Filter server properties"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="form-input"
          style={{
            paddingLeft: "calc(35px * var(--bsm-spacing-scale))",
            width: "100%",
            maxWidth: "400px",
          }}
        />
      </div>

      {loading && properties.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "calc(20px * var(--bsm-spacing-scale))",
          }}
        >
          <div className="spinner"></div> Loading properties…
        </div>
      ) : (
        <form
          id="server-properties-form"
          onSubmit={handleSave}
          className="form-group"
          aria-busy={saving}
        >
          <fieldset className="form-fields" disabled={loading || saving}>
            {Object.entries(groupedProperties).map(
              ([groupName, groupProps]) => {
                if (groupProps.length === 0) return null;
                const isCollapsed = collapsedSections[groupName];
                return (
                  <div
                    key={groupName}
                    style={{
                      marginBottom: "calc(20px * var(--bsm-spacing-scale))",
                      border: "1px solid var(--border-color)",
                      borderRadius: "5px",
                      background: "var(--container-background-color)",
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      className="property-section-toggle"
                      onClick={() => toggleSection(groupName)}
                      style={{
                        padding:
                          "calc(10px * var(--bsm-spacing-scale)) calc(15px * var(--bsm-spacing-scale))",
                        background: "var(--bsm-surface-raised)",
                        borderBottom: isCollapsed
                          ? "none"
                          : "1px solid var(--border-color)",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontWeight: "bold",
                      }}
                    >
                      <span>
                        {groupName} Properties ({groupProps.length})
                      </span>
                      {isCollapsed ? (
                        <ChevronDown size={18} />
                      ) : (
                        <ChevronUp size={18} />
                      )}
                    </button>

                    {!isCollapsed && (
                      <div
                        style={{
                          padding: "calc(20px * var(--bsm-spacing-scale))",
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill, minmax(min(100%, 280px), 1fr))",
                          gap: "calc(20px * var(--bsm-spacing-scale))",
                        }}
                      >
                        {groupProps.map((prop) => (
                          <div
                            key={prop.key}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                            }}
                          >
                            <label
                              htmlFor={prop.missing ? undefined : prop.key}
                              className="form-label"
                              style={{
                                marginBottom:
                                  "calc(5px * var(--bsm-spacing-scale))",
                                fontSize: "var(--bsm-small-size)",
                                color: "var(--text-color-secondary)",
                              }}
                              title={prop.key}
                            >
                              {prop.key.replace(/-/g, " ")}
                            </label>
                            {renderInput(prop)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              },
            )}

            {/* Custom Property Section */}
            <div
              style={{
                marginBottom: "calc(20px * var(--bsm-spacing-scale))",
                border: "1px solid var(--border-color)",
                borderRadius: "5px",
                background: "var(--container-background-color)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding:
                    "calc(10px * var(--bsm-spacing-scale)) calc(15px * var(--bsm-spacing-scale))",
                  background: "var(--bsm-surface-raised)",
                  borderBottom: "1px solid var(--border-color)",
                  fontWeight: "bold",
                }}
              >
                Add Custom Property
              </div>
              <div
                style={{
                  padding: "calc(20px * var(--bsm-spacing-scale))",
                  display: "flex",
                  gap: "calc(10px * var(--bsm-spacing-scale))",
                  alignItems: "flex-end",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    minWidth: "200px",
                  }}
                >
                  <label
                    className="form-label"
                    style={{
                      display: "block",
                      marginBottom: "calc(5px * var(--bsm-spacing-scale))",
                      fontSize: "var(--bsm-small-size)",
                    }}
                    htmlFor="serverproperties-field-1"
                  >
                    Property Key
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. max-threads"
                    value={newPropKey}
                    onChange={(e) => setNewPropKey(e.target.value)}
                    style={{
                      width: "100%",
                    }}
                    id="serverproperties-field-1"
                  />
                </div>
                <div
                  style={{
                    flex: 1,
                    minWidth: "200px",
                  }}
                >
                  <label
                    className="form-label"
                    style={{
                      display: "block",
                      marginBottom: "calc(5px * var(--bsm-spacing-scale))",
                      fontSize: "var(--bsm-small-size)",
                    }}
                    htmlFor="serverproperties-field-2"
                  >
                    Value
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Value"
                    value={newPropValue}
                    onChange={(e) => setNewPropValue(e.target.value)}
                    style={{
                      width: "100%",
                    }}
                    id="serverproperties-field-2"
                  />
                </div>
                <button
                  className="action-button secondary"
                  onClick={handleAddCustomProperty}
                  style={{
                    marginBottom: "calc(1px * var(--bsm-spacing-scale))",
                  }}
                  type="button"
                >
                  Add Property
                </button>
              </div>
            </div>

            {/* Bottom Save Button for convenience */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: "calc(20px * var(--bsm-spacing-scale))",
                gap: "calc(10px * var(--bsm-spacing-scale))",
              }}
            >
              <button
                type="button"
                className="action-button secondary"
                onClick={() => setShowRawModal(true)}
                title="View Properties File"
              >
                <FileText
                  size={16}
                  style={{
                    marginRight: "calc(5px * var(--bsm-spacing-scale))",
                  }}
                />{" "}
                View File
              </button>
              <button
                type="submit"
                className="action-button"
                disabled={loading || saving || draft.conflicted}
              >
                {setupFlow ? (
                  <>
                    Save & Continue{" "}
                    <ArrowRight
                      size={16}
                      style={{
                        marginLeft: "calc(5px * var(--bsm-spacing-scale))",
                      }}
                    />
                  </>
                ) : (
                  <>
                    <Save
                      size={16}
                      style={{
                        marginRight: "calc(5px * var(--bsm-spacing-scale))",
                      }}
                    />{" "}
                    {saving ? "Saving…" : "Save Changes"}
                  </>
                )}
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {!setupFlow && (
        <WorldSettings
          server={selectedServer}
          blocked={draft.dirty || draft.conflicted || saving || loading}
        />
      )}

      {/* Raw Content Modal */}
      {showRawModal && (
        <Modal
          title={
            <>
              <FileText
                size={20}
                style={{
                  marginRight: "calc(10px * var(--bsm-spacing-scale))",
                }}
              />
              Raw server.properties
            </>
          }
          onClose={() => setShowRawModal(false)}
          closeDisabled={saving}
          className="addon-dialog"
        >
          <div
            style={{
              padding: "calc(20px * var(--bsm-spacing-scale))",
              overflowY: "auto",
              flex: 1,
              textAlign: "left",
            }}
          >
            <QueryStatus query={rawQuery} />
            {rawQuery.isPending ? (
              <p role="status">Loading raw properties…</p>
            ) : rawContent ? (
              <SyntaxHighlighter
                language="properties"
                style={atomOneDark}
                customStyle={{
                  background: "rgba(0, 0, 0, 0.3)",
                  padding: "calc(15px * var(--bsm-spacing-scale))",
                  borderRadius: "5px",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  margin: 0,
                  fontSize: "0.95em",
                  lineHeight: "1.5",
                }}
                wrapLines={true}
                wrapLongLines={true}
              >
                {rawContent}
              </SyntaxHighlighter>
            ) : (
              <div
                style={{
                  textAlign: "center",
                  color: "var(--text-color-secondary)",
                }}
              >
                No raw content available.
              </div>
            )}
          </div>
          <div
            style={{
              padding:
                "calc(15px * var(--bsm-spacing-scale)) calc(20px * var(--bsm-spacing-scale))",
              borderTop: "1px solid var(--border-color, #555)",
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <button
              className="action-button secondary"
              onClick={() => setShowRawModal(false)}
              type="button"
            >
              Close
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
export default ServerProperties;
