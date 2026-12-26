/** Tamaño del número en pantalla según su longitud; las medidas están en calculator.css. */
export const displaySize = (text: string): 'xl' | 'l' | 'm' | 's' =>
  text.length > 40 ? 's' : text.length > 14 ? 'm' : text.length > 9 ? 'l' : 'xl';
