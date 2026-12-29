import { router } from 'expo-router';

import { Camera } from '@/components/camera';
import { useDraft } from '@/state/draft';

export default function TakeCamera() {
  const { start } = useDraft();
  return (
    <Camera
      sample="take"
      hint="Aletleri yan yana koy, hepsi görünsün"
      onPhoto={(photo) => {
        void start(photo);
        // "Yeniden çek" ile gelindiyse kontrol ekranı altta duruyordur; ikincisi açılmasın.
        router.dismissTo('/take/review');
      }}
    />
  );
}
