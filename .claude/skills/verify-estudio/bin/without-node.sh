# Sourced, never run, with WITHOUT_NODE_FOLDER set: takes Node off PATH, as on a computer that never
# had one. Each PATH folder that holds a Node program gives way to a folder of links to everything
# else in it, made once under $WITHOUT_NODE_FOLDER. Claude Code runs this file before each Bash
# command (CLAUDE_ENV_FILE), because its shell snapshot reads the maintainer's profile, which puts
# Node back.
without_node_folder() {
  local folder=$1 program links making
  for program in node nodejs npm npx corepack node.exe; do
    [ -e "$folder/$program" ] || [ -L "$folder/$program" ] || continue
    links="$WITHOUT_NODE_FOLDER/${folder//\//%}"
    if [ ! -d "$links" ]; then
      making=$(mktemp -d "$WITHOUT_NODE_FOLDER/making.XXXXXX") || return 1
      ln -s "$folder"/* "$making/"
      (cd "$making" && rm -f node nodejs npm npx corepack node.exe)
      mv -T "$making" "$links" 2>/dev/null || rm -rf "$making"
    fi
    printf '%s\n' "$links"
    return 0
  done
  printf '%s\n' "$folder"
}

without_node_path() {
  local rest="$PATH:" folder kept=
  while [ -n "$rest" ]; do
    folder=${rest%%:*}
    rest=${rest#*:}
    case "$folder" in
      '' | "$WITHOUT_NODE_FOLDER"/*) ;;
      *) folder=$(without_node_folder "$folder") || return 1 ;;
    esac
    [ -z "$folder" ] || kept="${kept:+$kept:}$folder"
  done
  printf '%s\n' "$kept"
}

PATH=$(without_node_path)
export PATH
