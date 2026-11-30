import json
import os
import re
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

URL_LOGIN = "https://pi3latam.necomplus.net/"
URL_HISTORICO = "https://pi3latam.necomplus.net/GestionIntervenciones/ConsultaHistorico"

USUARIO = os.getenv("WEB_USER")
PASSWORD = os.getenv("WEB_PASS")
ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", "/tmp/artifacts"))


def localizar_input_y_lupa_n_orden(page):
    etiqueta = page.locator("text=N° de Orden").or_(page.locator("text=Nº de Orden")).first
    etiqueta.wait_for(state="visible", timeout=20000)

    for nivel in (1, 2, 3):
        contenedor = etiqueta.locator(f"xpath=ancestor::*[self::div or self::td or self::form][{nivel}]")
        if contenedor.count() == 0:
            continue
        inputs = contenedor.locator("input[type='text'], input:not([type='hidden'])")
        if inputs.count() > 0:
            input_ot = inputs.first
            lupa = contenedor.locator(
                "button, a, [role='button'], input[type='image'], img, i, span"
            )
            for idx in range(lupa.count()):
                cand = lupa.nth(idx)
                if cand.is_visible():
                    box = cand.bounding_box()
                    if box and box["width"] > 0 and box["height"] > 0:
                        return input_ot, cand
            return input_ot, None

    raise RuntimeError("No se encontró el input o botón lupa de N° de Orden.")


def localizar_modal_abierto(page):
    selectores_modal = [
        ".modal.show .modal-dialog",
        ".modal.show .modal-content",
        ".p-dialog:visible",
        "[role='dialog']:visible",
        ".ui-dialog:visible",
    ]
    for sel in selectores_modal:
        loc = page.locator(sel).last
        try:
            loc.wait_for(state="visible", timeout=8000)
            return loc
        except Exception:
            continue
    raise RuntimeError("No se detectó ningún modal abierto tras presionar la lupa.")


def main():
    ot = re.sub(r"[^0-9]", "", sys.argv[1] if len(sys.argv) > 1 else "")[:8]
    if len(ot) != 8:
        raise ValueError("El número de OT debe tener 8 dígitos.")
    if not USUARIO or not PASSWORD:
        raise RuntimeError("Faltan credenciales WEB_USER o WEB_PASS en el entorno.")

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    ts = int(time.time() * 1000)
    antes_lupa_filename = f"ot_{ot}_antes_lupa_{ts}.png"
    busqueda_filename = f"ot_{ot}_busqueda_{ts}.png"
    modal_filename = f"ot_{ot}_modal_{ts}.png"

    antes_lupa_path = ARTIFACTS_DIR / antes_lupa_filename
    busqueda_path = ARTIFACTS_DIR / busqueda_filename
    modal_path = ARTIFACTS_DIR / modal_filename

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        page.set_default_timeout(30000)

        # 1. Iniciar sesión en Pi3
        page.goto(URL_LOGIN, wait_until="networkidle")
        page.fill("#Id", USUARIO)
        page.fill("#Password", PASSWORD)
        page.click('button:has-text("Iniciar Sesión"), input[type="submit"], button[type="submit"]')
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)

        # 2. Ir a Histórico de intervenciones
        page.goto(URL_HISTORICO, wait_until="networkidle")
        page.wait_for_timeout(1500)

        # 3. Escribir OT debajo de N° de Orden, capturar antes y pulsar la lupa
        input_ot, lupa_btn = localizar_input_y_lupa_n_orden(page)
        input_ot.click()
        input_ot.fill(ot)
        page.wait_for_timeout(400)

        # Captura ANTES de darle al botón lupa y guardar como artifact en Render
        page.screenshot(path=str(antes_lupa_path), full_page=False)

        if lupa_btn is not None:
            lupa_btn.click(timeout=10000)
        else:
            input_ot.press("Enter")
        page.wait_for_timeout(800)

        # Captura tras dar clic en la lupa y guardar como artifact en Render
        page.screenshot(path=str(busqueda_path), full_page=False)

        # 4. Esperar el modal y capturar SOLO el modal
        modal_loc = localizar_modal_abierto(page)
        page.wait_for_timeout(800)
        modal_loc.screenshot(path=str(modal_path))

        browser.close()

    print(json.dumps({
        "ok": True,
        "ot": ot,
        "antes_lupa_artifact": antes_lupa_filename,
        "busqueda_artifact": busqueda_filename,
        "modal_image_url": f"/artifacts/{modal_filename}",
    }))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.stderr.write(str(exc))
        sys.exit(1)
    
