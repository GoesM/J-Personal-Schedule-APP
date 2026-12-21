package cn.goesm.jcalendar;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONException;
import org.json.JSONObject;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Native-only HTTPS transport. Callers supply neither headers nor destination paths outside the API. */
final class CloudClient {
  static final String RELEASE_PAGE = "https://github.com/GoesM/J-Personal-Schedule-APP/releases/latest";
  private static final String RELEASE_API = "https://api.github.com/repos/GoesM/J-Personal-Schedule-APP/releases/latest";
  private static final Pattern CODE = Pattern.compile("js1\\.([0-9a-f]{64}|ca)\\.([A-Za-z0-9_-]{43})");
  private static final Pattern INSTANCE = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
  private static final int SYNC_BYTES = 3 * 1024 * 1024;

  private static final class Problem extends IOException {
    Problem(String message) { super(message); }
  }

  static String baseUrl(String input) throws IOException {
    try {
      URI url = new URI(input.trim());
      String path = url.getRawPath().replaceFirst("/+$", "");
      if (input.length() <= 2048 && "https".equalsIgnoreCase(url.getScheme()) && url.getHost() != null
          && url.getRawUserInfo() == null && url.getRawQuery() == null && url.getRawFragment() == null
          && url.getPort() != 0 && url.getPort() <= 65535 && path.matches("(/[A-Za-z0-9._~-]+)*")
          && !Pattern.compile("/\\.{1,2}(/|$)").matcher(path).find()) {
        return new URI("https", null, url.getHost().toLowerCase(Locale.ROOT),
          url.getPort() == 443 ? -1 : url.getPort(), path, null, null).toString();
      }
    } catch (URISyntaxException | NullPointerException ignored) {
      // Do not echo user input: malformed URLs can contain pasted credentials.
    }
    throw new Problem("请填写 HTTPS 服务地址，检查主机、端口和路径，并移除账号、查询参数或片段。");
  }

  private static boolean cloud(JSONObject value) { return "cloud".equals(value.opt("mode")); }

  // A blank code may reuse the existing credential only for its original service.
  // Persist/forward a strict allowlist so old Git tokens never enter cloud requests.
  static JSONObject config(JSONObject input, JSONObject saved, boolean requireInstance) throws Exception {
    if (!cloud(input)) throw new Problem("请先配对云服务。");
    String url = baseUrl(input.optString("url", ""));
    String code = input.optString("code", "").trim();
    if (code.isEmpty() && cloud(saved) && url.equals(saved.optString("url"))) code = saved.optString("code", "");
    if (!CODE.matcher(code).matches()) throw new Problem("请完整粘贴云服务生成的设备授权码。");
    JSONObject config = new JSONObject().put("mode", "cloud").put("url", url).put("code", code);
    if (requireInstance) {
      Object value = input.opt("instance");
      if (!(value instanceof String) || !INSTANCE.matcher((String) value).matches())
        throw new Problem("缺少有效的云服务实例标识，请重新验证连接。");
      config.put("instance", value);
    }
    return config;
  }

  static JSONObject call(JSONObject request, JSONObject saved) throws Exception {
    String path = request.optString("path");
    boolean test = request.has("config");
    boolean sync = "/v1/sync".equals(path);
    if ((!sync && !"/v1/status".equals(path)) || (sync && test) || (!sync && request.has("body")))
      throw new Problem("云端请求的路径或参数无效。");
    JSONObject body = request.optJSONObject("body");
    if (sync && body == null) throw new Problem("同步需要 JSON 对象。");
    if (test && request.optJSONObject("config") == null) throw new Problem("测试连接需要云服务配置。");
    JSONObject cfg = config(test ? request.getJSONObject("config") : saved, saved, !test);
    if (sync && !cfg.getString("instance").equals(body.opt("instance")))
      throw new Problem("云端空间已切换，请重新加载。");
    Matcher code = CODE.matcher(cfg.getString("code"));
    if (!code.matches()) throw new Problem("授权码格式错误。");
    return request(new URL(cfg.getString("url") + path), code.group(1), code.group(2), body, SYNC_BYTES);
  }

  static JSONObject latestRelease() throws Exception {
    JSONObject json = request(new URL(RELEASE_API), "ca", null, null, 512 * 1024);
    Object tag = json.opt("tag_name");
    if (!(tag instanceof String) || ((String) tag).isEmpty() || ((String) tag).length() > 128)
      throw new Problem("GitHub 返回的版本标签无效。");
    return new JSONObject().put("tag_name", tag);
  }

  // The code authenticates the exact leaf certificate. HttpsURLConnection's
  // platform hostname verifier still checks the DNS / IP identity on this connection.
  static void pin(HttpsURLConnection http, String hex) throws GeneralSecurityException {
    byte[] expected = new byte[32];
    for (int i = 0; i < expected.length; i++)
      expected[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
    X509TrustManager trust = new X509TrustManager() {
      public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
      public void checkClientTrusted(X509Certificate[] chain, String auth) throws CertificateException {
        throw new CertificateException("不支持客户端证书");
      }
      public void checkServerTrusted(X509Certificate[] chain, String auth) throws CertificateException {
        if (chain == null || chain.length == 0) throw new CertificateException("缺少服务器证书");
        chain[0].checkValidity();
        try {
          byte[] actual = MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
          if (!MessageDigest.isEqual(expected, actual)) throw new CertificateException("证书指纹不符");
        } catch (java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
      }
    };
    SSLContext context = SSLContext.getInstance("TLS");
    context.init(null, new TrustManager[]{trust}, null);
    http.setSSLSocketFactory(context.getSocketFactory());
  }

  private static byte[] read(InputStream stream, int limit) throws IOException {
    if (stream == null) throw new Problem("服务器返回了空响应。");
    try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      byte[] buffer = new byte[8192];
      for (int n; (n = in.read(buffer)) != -1;) {
        if (n > limit - out.size()) throw new Problem("服务器响应超过大小限制。");
        out.write(buffer, 0, n);
      }
      return out.toByteArray();
    }
  }

  private static Problem statusError(HttpsURLConnection http, int status, boolean github) {
    if (github) return new Problem("GitHub 版本查询失败（HTTP " + status + "）。");
    switch (status) {
      case 400: return new Problem("同步请求格式无效，请检查客户端版本。");
      case 401: case 403: return new Problem("设备授权码无效或已撤销，请重新配对。");
      case 404: return new Problem("未找到云服务接口，请检查服务地址及路径。");
      case 409:
        String reason = "";
        try {
          reason = new JSONObject(new String(read(http.getErrorStream(), 8192), UTF_8)).optString("error");
        } catch (IOException | JSONException ignored) { /* Fall back to generic conflict. */ }
        if ("instance_mismatch".equals(reason)) return new Problem("云服务实例已变更，请重新配对（instance_mismatch）。");
        if ("invalid_cursor".equals(reason)) return new Problem("本机同步位置超出服务器记录（invalid_cursor）。");
        if ("op_conflict".equals(reason)) return new Problem("同步记录标识发生冲突（op_conflict）。");
        return new Problem("云端同步记录冲突。");
      case 413: return new Problem("同步批次超过服务器的大小限制。");
      case 429: return new Problem("请求过于频繁，请稍后重试。");
      case 503: return new Problem("云服务暂不可用，请稍后重试。");
      default: return new Problem("云服务请求失败（HTTP " + status + "）。");
    }
  }

  private static JSONObject request(URL url, String fingerprint, String token, JSONObject body, int max) throws Exception {
    HttpsURLConnection http = (HttpsURLConnection) url.openConnection();
    try {
      http.setInstanceFollowRedirects(false);
      http.setUseCaches(false);
      http.setConnectTimeout(12000);
      http.setReadTimeout(25000);
      if (!"ca".equals(fingerprint)) pin(http, fingerprint);
      http.setRequestProperty("Accept", "application/json");
      http.setRequestProperty("User-Agent", "J-Personal-Schedule-APP");
      if (token != null) http.setRequestProperty("Authorization", "Bearer " + token);
      if (body != null) {
        byte[] bytes = body.toString().getBytes(UTF_8);
        if (bytes.length > SYNC_BYTES) throw new Problem("同步批次超过 3 MiB。");
        http.setRequestMethod("POST");
        http.setDoOutput(true);
        http.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        http.setFixedLengthStreamingMode(bytes.length);
        try (OutputStream out = http.getOutputStream()) { out.write(bytes); }
      }
      int status = http.getResponseCode();
      if (status >= 300 && status < 400) throw new Problem("服务地址发生重定向，请核对并填写最终 HTTPS 地址。");
      if (status != 200) throw statusError(http, status, token == null);
      return new JSONObject(new String(read(http.getInputStream(), max), UTF_8));
    } catch (Problem e) {
      throw e;
    } catch (GeneralSecurityException | SSLException e) {
      throw new Problem("服务器证书校验失败，请核对服务地址、设备时间和授权码。");
    } catch (SocketTimeoutException e) {
      throw new Problem("网络连接超时，请稍后重试。");
    } catch (JSONException e) {
      throw new Problem("服务器返回的数据不是有效的 JSON 对象。");
    } catch (IOException e) {
      throw new Problem("无法连接服务器，请检查网络与 HTTPS 服务地址。");
    } finally { http.disconnect(); }
  }
}
