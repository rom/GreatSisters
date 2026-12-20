#!/usr/bin/env bash
# Installs GreatSisters as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [options]
#        sudo scripts/install.sh --uninstall
# Options:
#   -b BINARY   server binary to install       (default: ./bin/greatsisters, see `make build`)
#   -p PORT     game port written to a new config and to SocketBindAllow (default: 8080)
#   -a ADDR     listen address for a new config (default: 127.0.0.1; 0.0.0.0 for LAN/public)
#   -M MAC      selinux | apparmor | none | auto  (default: auto: SELinux module when SELinux
#               is enabled and selinux-policy-devel is installed, else the AppArmor profile
#               when AppArmor is enabled)
#   -n          install only, do not enable/start the service
#   -h          show this help
#
# What it does (idempotent; existing configuration and scores are kept):
#   * creates the system user and group "greatsisters"
#   * installs the binary to /usr/local/bin/greatsisters (root owned, 0755)
#   * creates /etc/greatsisters/config.yaml from configs/greatsisters.example.yaml
#     (dataDir /var/lib/greatsisters) unless it exists, and /etc/greatsisters/tls
#   * creates /var/lib/greatsisters (0700, owned by greatsisters)
#   * installs deploy/systemd/* (service + certificate reload path unit)
#   * loads the SELinux module or the AppArmor profile (see -M)
#   * validates the configuration as the service user, enables and starts the service
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)

usage() { sed -n '2,27p' "$0" | sed 's/^# \{0,1\}//'; }
die() { echo "error: $*" >&2; exit 1; }

[ "${1:-}" = "-h" ] && { usage; exit 0; }
[ "$(id -u)" -eq 0 ] || die "run as root (sudo)"

units=(greatsisters.service greatsisters-certs-reload.path greatsisters-certs-reload.service)
have_systemd=0
command -v systemctl >/dev/null && [ -d /run/systemd/system ] && have_systemd=1

if [ "${1:-}" = "--uninstall" ]; then
  if [ "$have_systemd" -eq 1 ]; then
    systemctl disable --now greatsisters.service greatsisters-certs-reload.path 2>/dev/null || true
  fi
  for u in "${units[@]}"; do rm -f "/etc/systemd/system/$u"; done
  [ "$have_systemd" -eq 1 ] && systemctl daemon-reload
  rm -f /usr/local/bin/greatsisters
  rm -rf /usr/local/share/doc/greatsisters
  if command -v semodule >/dev/null && grep -qx 'greatsisters.*' < <(semodule -l 2>/dev/null); then
    semodule -r greatsisters || true
  fi
  if [ -f /etc/apparmor.d/usr.local.bin.greatsisters ]; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.greatsisters 2>/dev/null || true
    rm -f /etc/apparmor.d/usr.local.bin.greatsisters
  fi
  echo "Uninstalled. Configuration (/etc/greatsisters), scores (/var/lib/greatsisters) and the user were kept."
  exit 0
fi

bin=$root/bin/greatsisters port=8080 addr=127.0.0.1 mac=auto start=1
while getopts "b:p:a:M:nh" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    p) port=$OPTARG ;;
    a) addr=$OPTARG ;;
    M) mac=$OPTARG ;;
    n) start=0 ;;
    h) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
done
[ -x "$bin" ] || die "$bin not found; run 'make build' first (or pass -b)"
[[ "$port" =~ ^[0-9]{1,5}$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || die "invalid port $port"
[[ "$addr" =~ ^[0-9A-Fa-f:.]+$|^localhost$ ]] || die "invalid address $addr"
case "$mac" in selinux|apparmor|none|auto) ;; *) die "-M must be selinux, apparmor, none or auto" ;; esac
"$bin" -version >/dev/null || die "$bin does not run on this machine"

# --- user and directories --------------------------------------------------------
if ! getent passwd greatsisters >/dev/null; then
  useradd --system --user-group --no-create-home --home-dir /var/lib/greatsisters \
    --shell "$(command -v nologin || echo /bin/false)" --comment "GreatSisters game server" greatsisters
  echo "created system user greatsisters"
fi

install -o root -g root -m 0755 "$bin" /usr/local/bin/greatsisters.new
mv -f /usr/local/bin/greatsisters.new /usr/local/bin/greatsisters
echo "installed /usr/local/bin/greatsisters ($(/usr/local/bin/greatsisters -version))"

install -d -o root -g greatsisters -m 0750 /etc/greatsisters /etc/greatsisters/tls
install -d -o greatsisters -g greatsisters -m 0700 /var/lib/greatsisters
for f in /etc/greatsisters/tls/*.pem; do
  [ -e "$f" ] || continue
  chown root:greatsisters "$f"
  case "$f" in *privkey*|*key.pem) chmod 0640 "$f" ;; *) chmod 0644 "$f" ;; esac
done

cfg=/etc/greatsisters/config.yaml
if [ ! -f "$cfg" ]; then
  sed -e "s#^addr: 127.0.0.1 #addr: $addr #" \
      -e "s#^port: 8080 #port: $port #" \
      -e "s#^dataDir: data #dataDir: /var/lib/greatsisters #" \
      "$root/configs/greatsisters.example.yaml" > "$cfg.new"
  chown root:greatsisters "$cfg.new"
  chmod 0640 "$cfg.new"
  mv "$cfg.new" "$cfg"
  echo "created $cfg (port $port, address $addr)"
else
  echo "keeping existing $cfg"
fi

install -d -o root -g root -m 0755 /usr/local/share/doc/greatsisters
for d in INSTALL.md CONFIGURATION.md SECURITY.md; do
  [ -f "$root/docs/$d" ] && install -m 0644 "$root/docs/$d" /usr/local/share/doc/greatsisters/
done
install -m 0644 "$root/configs/greatsisters.example.yaml" /usr/local/share/doc/greatsisters/

# --- configuration check as the service user -----------------------------------------
setpriv=()
if command -v setpriv >/dev/null; then
  setpriv=(setpriv --reuid=greatsisters --regid=greatsisters --init-groups --)
fi
"${setpriv[@]}" /usr/local/bin/greatsisters -config "$cfg" -check-config

# --- systemd -----------------------------------------------------------------------------
for u in "${units[@]}"; do
  install -m 0644 "$root/deploy/systemd/$u" "/etc/systemd/system/$u.new"
  mv -f "/etc/systemd/system/$u.new" "/etc/systemd/system/$u"
done
# the unit allows binding only the configured port(s)
cfg_port=$("${setpriv[@]}" /usr/local/bin/greatsisters -config "$cfg" -print-config | sed -n 's/^port: \([0-9]*\)$/\1/p')
redir=$("${setpriv[@]}" /usr/local/bin/greatsisters -config "$cfg" -print-config | sed -n 's/^  redirectHttpPort: \([0-9]*\)$/\1/p')
allow="SocketBindAllow=tcp:${cfg_port:-$port}"
[ -n "$redir" ] && [ "$redir" != 0 ] && allow+="\nSocketBindAllow=tcp:$redir"
sed -i "s#^SocketBindAllow=tcp:8080\$#$allow#" /etc/systemd/system/greatsisters.service
if [ "${cfg_port:-$port}" -lt 1024 ] || { [ -n "$redir" ] && [ "$redir" != 0 ] && [ "$redir" -lt 1024 ]; }; then
  sed -i -e 's/^CapabilityBoundingSet=$//' -e 's/^AmbientCapabilities=$//' \
         -e 's/^#CapabilityBoundingSet=CAP_NET_BIND_SERVICE/CapabilityBoundingSet=CAP_NET_BIND_SERVICE/' \
         -e 's/^#AmbientCapabilities=CAP_NET_BIND_SERVICE/AmbientCapabilities=CAP_NET_BIND_SERVICE/' \
         -e 's/^#SystemCallFilter=capset/SystemCallFilter=capset/' \
         -e 's/^PrivateUsers=yes/PrivateUsers=no/' /etc/systemd/system/greatsisters.service
  echo "port below 1024: granted CAP_NET_BIND_SERVICE (dropped by the server after binding)"
fi

# --- mandatory access control ----------------------------------------------------------
if [ "$mac" = auto ]; then
  mac=none
  if command -v selinuxenabled >/dev/null && selinuxenabled; then
    if [ -f /usr/share/selinux/devel/Makefile ]; then mac=selinux
    else echo "SELinux is enabled but selinux-policy-devel is missing: the server runs without its own SELinux domain" >&2; fi
  elif [ -d /sys/kernel/security/apparmor ] && command -v apparmor_parser >/dev/null; then
    mac=apparmor
  fi
fi
case "$mac" in
  selinux)
    ports=("${cfg_port:-$port}")
    [ -n "$redir" ] && [ "$redir" != 0 ] && ports+=("$redir")
    "$root/deploy/selinux/build.sh" "${ports[@]}" ;;
  apparmor)
    install -m 0644 "$root/deploy/apparmor/usr.local.bin.greatsisters" /etc/apparmor.d/usr.local.bin.greatsisters
    apparmor_parser -r /etc/apparmor.d/usr.local.bin.greatsisters
    echo "AppArmor profile loaded (greatsisters)" ;;
  none) ;;
esac

if [ "$have_systemd" -eq 0 ]; then
  echo "systemd is not running: start the server yourself, e.g."
  echo "  ${setpriv[*]} /usr/local/bin/greatsisters -config $cfg"
  exit 0
fi
systemctl daemon-reload
if [ "$start" -eq 1 ]; then
  systemctl enable greatsisters.service
  systemctl restart greatsisters.service
  if [ -f /etc/greatsisters/tls/fullchain.pem ]; then systemctl enable --now greatsisters-certs-reload.path; fi
  systemctl --no-pager --lines=5 status greatsisters.service || true
fi

cat <<MSG

Installed. Next steps:
  * edit $cfg and run: systemctl restart greatsisters
  * TLS: scripts/letsencrypt.sh -d your.domain -m you@example.com   (or scripts/gen-selfsigned.sh -o /etc/greatsisters/tls)
  * security report: systemd-analyze security greatsisters.service
  * logs: journalctl -u greatsisters -f
MSG
