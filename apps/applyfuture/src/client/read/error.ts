/**
 * Why a paper could not be read:
 * type – neither a PDF nor a picture; big – over READ_MAX; broken – damaged or not to be opened; locked – the PDF asks for a password;
 * unclear – there are no words, or they cannot be made out; network – the reader could not be fetched;
 * unsupported – this browser cannot do it; stopped – the person stopped it.
 */
export type ReadProblem = 'type' | 'big' | 'broken' | 'locked' | 'unclear' | 'network' | 'unsupported' | 'stopped';

export class ReadError extends Error {
  constructor(readonly code: ReadProblem, options?: ErrorOptions) {
    super(code, options);
    this.name = 'ReadError';
  }
}
