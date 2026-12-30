# chybejici web.enabled znamena zapnuty web, stejne jako ve spravci
def web_enabled:
  if (.web | has("enabled")) then .web.enabled else true end;

if .format != 1 or (.modules | type) != "object" then
  error("Neznámý formát katalogu.")
else
  "## Agendy ve vydání",
  "",
  "Web v balíčku uvádí, zda vydání obsahuje webové rozhraní agendy. Ve škole záleží také na instalaci a oprávněních účtu.",
  "",
  "| Agenda | Identifikátor | Verze | Web v balíčku |",
  "| --- | --- | --- | --- |",
  (.modules | to_entries | sort_by(.key)[] |
    .key as $id | .value |
    if .id != $id or (web_enabled | type) != "boolean" then
      error("Neplatná agenda v katalogu: " + $id)
    else
      "| \(.title | gsub("[|\\r\\n]"; " ") | @html) | `\($id)` | \(.version) | \(if web_enabled then "ano" else "ne" end) |"
    end)
end
