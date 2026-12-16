const BATCH_FLAG = /--lote='((?:[^']|'\\'')*)'/;

export function batchOf(command) {
  const [, quoted] = BATCH_FLAG.exec(command);
  return JSON.parse(quoted.replaceAll("'\\''", "'"));
}

export function remotionCliStillCommand(estudio, still, output, ...flags) {
  const props = still.propsArquivo ? [`--props="${still.propsArquivo}"`] : [];
  const inline = still.props ? [`--props='${JSON.stringify(still.props).replaceAll("'", "'\\''")}'`] : [];
  return [
    `cd "${estudio}" && "${process.execPath}" "node_modules/@remotion/cli/remotion-cli.js" still src/index.ts ${still.composicao} "${output}"`,
    ...props, ...inline, `--frame=${still.quadro}`, ...flags,
  ].join(' ');
}

export function remotionCliRenderCommand(estudio, video, output, ...flags) {
  const props = video.propsArquivo ? [`--props="${video.propsArquivo}"`] : [];
  const inline = video.props ? [`--props='${JSON.stringify(video.props).replaceAll("'", "'\\''")}'`] : [];
  const frames = video.intervalo ? [`--frames=${video.intervalo[0]}-${video.intervalo[1]}`] : [];
  return [
    `cd "${estudio}" && "${process.execPath}" "node_modules/@remotion/cli/remotion-cli.js" render src/index.ts ${video.composicao} "${output}"`,
    ...props, ...inline, ...(video.mudo ? ['--muted'] : []), ...frames, `--codec=${video.codec}`, ...flags,
  ].join(' ');
}
