export function keepShortWords(text: string) {
  return text.replace(
    /(?<![а-яё])(?:а|без|в|во|для|до|за|и|из|или|к|ко|на|над|не|но|о|об|от|по|под|при|про|с|со|у|через) +(?=[а-яё0-9])/giu,
    match => match.trimEnd() + '\u00a0',
  );
}
