#!/usr/bin/env bash
# Called in a fresh CI checkout. Never build or push from a developer's working tree.
set -euo pipefail
target="${1:?target required}"
event="${2:?event SHA required}"
die() {
  echo "::error::$*" >&2; exit 1
}
repo() { git -C theme-ci "$@"; }
tip() { repo rev-parse --verify --quiet "refs/remotes/origin/$1" || true; }
current() {
  local line
  line="$(repo ls-remote --refs origin "refs/heads/$1")" || return 1
  printf '%s' "${line%%[[:space:]]*}"
}
[[ "${GITHUB_ACTIONS:-}" == true && "$event" =~ ^[0-9a-f]{40}$ ]] || die "CI only"
[[ "$(repo branch --show-current)" == main && -z "$(repo status --porcelain)" ]] || die "expected a clean main"
if [[ "${DEMO_ONLY:-false}" == true ]]; then
  [[ "$target" == demo ]] || die "this theme only publishes demo"
else
  repo ls-files --error-unmatch .github/installation.json >/dev/null || die "migrate demo content and review installation defaults before enabling publishing"
fi
main="$(repo rev-parse HEAD)"
demo="$(tip demo)"
release="$(tip release)"
[[ "$main" == "$(tip main)" ]] || die "main moved during checkout"
[[ "$target" == demo || "$target" == release ]] || die "unexpected target"
[[ "$main" == "$event" ]] || die "stale main revision"
# Only the demo side of the merge base can contain pending editor changes.
if [[ -n "$demo" ]]; then
  repo diff --exit-code --name-only "$main...$demo" -- . ':!assets/vite-mixer.css' ':!assets/vite-mixer.js' ':!assets/vite-mixer.*.css' ':!assets/vite-mixer.*.js' ':!snippets/vite-mixer.liquid' ||
    die "Publication paused: review demo changes with sync, merge them locally and push main again"
fi
repo config user.name 'github-actions[bot]'
repo config user.email '41898282+github-actions[bot]@users.noreply.github.com'
generated=('assets/vite-mixer*.css' 'assets/vite-mixer*.js' snippets/vite-mixer.liquid)
content=(config/settings_data.json 'templates/*.json' 'sections/*-group.json' locales/en.default.json)
# Always publish a snapshot of main, retaining the prior target as an ancestor.
if [[ "$target" == demo && -n "$demo" ]]; then
  repo merge --no-ff --no-commit -s ours "$demo"
elif [[ "$target" == release ]]; then
  if [[ -n "$release" ]]; then
    previous="$(repo log -1 --format='%(trailers:key=Theme-Source,valueonly)' "$release")"
    [[ "$(repo log -1 --format=%s "$release")" == "Publish release" && "$previous" == "$(repo rev-parse "$release^1")" ]] || die "unexpected release history"
    repo merge-base --is-ancestor "$previous" "$main" || die "release source is not on main"
    repo merge --no-ff --no-commit -s ours "$release"
  fi
fi

files="$(repo ls-files -- 'templates/*.json' 'sections/*.json' 'config/*.json' 'locales/*.json')"
mapfile -t json <<<"$files"
check_json() {
  node scripts/check-theme-content-json.ts "$@" theme-ci "$(repo write-tree)" "${json[@]}"
}
check_json
if [[ "$target" == release ]]; then
  node scripts/check-theme-content-json.ts theme-ci "$main" .github/installation.json
  node scripts/theme-installation.ts apply theme-ci
  repo add -- "${content[@]}"
  check_json --install-state
fi
shopify theme check --path theme-ci
vp run shopify build --path theme-ci
repo add -- "${generated[@]}"
repo diff --exit-code --name-only || die "unexpected build changes"
[[ -z "$(repo ls-files --others --exclude-standard)" ]] || die "untracked build output"
repo commit --allow-empty -m "Publish $target" -m "Theme-Source: $main"
head="$(repo rev-parse HEAD)"
remote_main="$(current main)"
remote_demo="$(current demo)"
[[ "$remote_main" == "$main" && "$remote_demo" == "$demo" ]] || die "main or demo changed during validation"
if [[ "$target" == release ]]; then
  remote_release="$(current release)"
  [[ "$remote_release" == "$release" ]] || die "release changed during validation"
fi
repo -c push.followTags=false push origin "$head:refs/heads/$target"
[[ "$(current "$target")" == "$head" ]] || die "check remote $target after push"
printf 'Source %s · %s %s\n' "$main" "$target" "$head" | tee -a "$GITHUB_STEP_SUMMARY"
