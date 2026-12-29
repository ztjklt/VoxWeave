// Called synchronously in the desktop main process, before any interactive
// Keychain request. Declining interaction applies only to this process and
// never grants access. A protected item stays unavailable until a user action.
#include <node_api.h>
#include <Security/Security.h>
#include <string.h>
#include <stdbool.h>

#if !defined(ZHIYU_TRIAL)
#error "Choose the desktop edition at build time"
#endif
static const char service[] = ZHIYU_SERVICE_NAME;
static const char *const accounts[] = {
    "desktop-settings-v1", "aliyun", "deepseek", "openai", "gemini"
};

static napi_value read_saved(napi_env env, napi_callback_info info) {
    napi_value arg = NULL, result = NULL;
    size_t count = 1;
    int32_t index = -1;
    if (napi_get_cb_info(env, info, &count, &arg, NULL, NULL) != napi_ok ||
        count != 1 || napi_get_value_int32(env, arg, &index) != napi_ok ||
        index < 0 || (size_t)index >= sizeof(accounts) / sizeof(accounts[0])) {
        napi_throw_error(env, NULL, "Unknown desktop credential");
        return NULL;
    }
    const char *account = accounts[index];
    Boolean was_allowed = false;
    void *data = NULL;
    UInt32 length = 0;
    OSStatus status = SecKeychainGetUserInteractionAllowed(&was_allowed);
    if (status == errSecSuccess) {
        status = SecKeychainSetUserInteractionAllowed(false);
        if (status == errSecSuccess) {
            status = SecKeychainFindGenericPassword(NULL, sizeof(service)-1, service,
                (UInt32)strlen(account), account, &length, &data, NULL);
            if (was_allowed && SecKeychainSetUserInteractionAllowed(true) != errSecSuccess)
                status = errSecInteractionNotAllowed;
        }
    }
    if (status == errSecItemNotFound) napi_get_null(env, &result);
    else if (status == errSecSuccess && data && length <= 32768)
        napi_create_string_utf8(env, data, length, &result);
    if (data) {
        memset_s(data, length, 0, length);
        SecKeychainItemFreeContent(NULL, data);
    }
    if (!result) napi_throw_error(env, NULL, "Keychain item unavailable without authorization");
    return result;
}

NAPI_MODULE_INIT() {
    napi_value read = NULL;
    if (napi_create_function(env, "readSaved", NAPI_AUTO_LENGTH, read_saved, NULL, &read) != napi_ok)
        return NULL;
    return read;
}
