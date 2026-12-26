// Evita la consola extra en Windows en versiones finales.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    astra_calculator_lib::run()
}
