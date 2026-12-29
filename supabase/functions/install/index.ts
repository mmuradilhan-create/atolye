// GET → uygulamanın indirme adresi. Davet mesajındaki bağlantı ve karekod hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/2Ma8LOJKqiuK-pqmwRBQNHDF2cADYgtU0BbUfdM-YHk.apk";
// Mağazadan kurulan uygulamanın daveti buraya gelir (?magaza=1); mağaza APK dağıtmaya izin vermez.
const PLAY = "https://play.google.com/store/apps/details?id=com.atolye.alettakip";
// iPhone APK açamaz. Önce TestFlight'ın herkese açık bağlantısı, mağazaya girince App Store adresi yazılır.
const IPHONE: string | null = null;

Deno.serve((req) => {
  const iphone = /iPhone|iPad|iPod/.test(req.headers.get("User-Agent") ?? "");
  const store = new URL(req.url).searchParams.get("magaza") === "1";
  const address = iphone ? IPHONE : store ? PLAY : APK;
  if (address) return new Response(null, { status: 302, headers: { Location: address, "Cache-Control": "no-store" } });
  return new Response("Atölye uygulaması henüz iPhone'da yok. Çıkınca aynı bağlantıdan indirilir.", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
});
