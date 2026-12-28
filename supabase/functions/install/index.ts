// GET → son Android sürümünün indirme adresi. Davet mesajındaki bağlantı hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/VNY1uYF_nvy4If4XMOeJY4K_Czgc9OKqNdJwWNnfwOU.apk";

Deno.serve(() =>
  new Response(null, { status: 302, headers: { Location: APK, "Cache-Control": "no-store" } })
);
