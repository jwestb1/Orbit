"""Constants for the Orbit integration."""

DOMAIN = "orbit"

# The core integrations Orbit discovers TVs and boxes from, mapped to the
# domain of the entity that takes remote-control commands (webostv has no
# remote.* entity) and a brand label for the picker. Only entities from these
# platforms are ever offered — keeps Orbit scoped to devices the card can
# drive, not unrelated remote.* entities (Harmony, Roku, etc.).
SUPPORTED_PLATFORMS = {
    "androidtv_remote": ("remote", "Android TV"),
    "samsungtv": ("remote", "Samsung"),
    "webostv": ("media_player", "LG"),
}

SUBENTRY_TYPE_BOX = "box"

CONF_RESTRICT_ADMIN_ONLY = "restrict_admin_only"
DEFAULT_RESTRICT_ADMIN_ONLY = True

# The entity commands are sent to; a media_player.* one for LG TVs.
CONF_REMOTE_ENTITY_ID = "remote_entity_id"
CONF_MEDIA_PLAYER_ENTITY_ID = "media_player_entity_id"
CONF_NAME = "name"

# frontend_user_data key prefixes the card writes personal overrides under
# (src/lib/app-shortcuts-storage.ts / ui-settings-storage.ts). Never renamed
# to match the frontend's own rebrand — these strings are never user-visible
# and changing them would require migration code for zero benefit.
FRONTEND_APPS_KEY_PREFIX = "shield-remote-card.apps."
FRONTEND_UI_SETTINGS_KEY_PREFIX = "shield-remote-card.ui-settings."
