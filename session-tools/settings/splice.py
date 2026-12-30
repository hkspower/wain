import sys
p = sys.argv[1]
lines = open(p, encoding="utf-8").read().split("\n")
start = next(i for i, l in enumerate(lines) if l == "      {/* Settings */}")
end = next(i for i, l in enumerate(lines) if l.startswith("      {/* The whole road, full screen"))
new = """      {/* Settings: every stored setting, in groups. See SettingsScreen. */}
      {settingsOpen && settings && (
        <SettingsScreen
          settings={settings}
          onPatch={updateSettings}
          onClose={() => setSettingsOpen(false)}
          renderInfo={renderInfo}
          onFullscreen={toggleFullscreen}
          pad={pad}
        />
      )}
""".split("\n")[:-1]
lines[start:end] = new
open(p, "w", encoding="utf-8").write("\n".join(lines))
print("replaced", end - start, "lines with", len(new))
