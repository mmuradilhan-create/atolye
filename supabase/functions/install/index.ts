// GET → uygulamanın indirme adresi. Davet mesajındaki bağlantı ve karekod hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/mrGfU-C6ld04lC8oVdFwc0vSLv1rD0bQWR6QKOdP_kw.apk";
// iPhone APK açamaz. Önce TestFlight'ın herkese açık bağlantısı, mağazaya girince App Store adresi yazılır.
const IPHONE: string | null = null;

Deno.serve((req) => {
  const iphone = /iPhone|iPad|iPod/.test(req.headers.get("User-Agent") ?? "");
  const address = iphone ? IPHONE : APK;
  if (address) return new Response(null, { status: 302, headers: { Location: address, "Cache-Control": "no-store" } });
  return new Response("Atölye uygulaması henüz iPhone'da yok. Çıkınca aynı bağlantıdan indirilir.", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
});
