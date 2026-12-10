# Instalar Runit en Windows (WSL)


Runit no funciona en PowerShell ni en cmd. Se usa dentro de WSL con Ubuntu.

En PowerShell, como administrador:

```powershell
wsl --install -d Ubuntu
```

Reinicia cuando lo pida y crea tu usuario de Ubuntu al abrirlo por primera vez. Después, dentro de Ubuntu, sigue la guía de Ubuntu (`/guia ubuntu`) según la versión que haya instalado WSL: en 24.04 basta con `apt`; en 22.04 instala Node con nvm.

```sh
npm install -g rit-runit
rit --setup
```

Notas específicas de WSL:

- `--copy` usa `clip.exe`, así que copia al portapapeles de Windows.
- `/schedule` depende de `systemctl --user`. En WSL no está garantizado.
- Los iconos Nerd Font se ven en Windows Terminal, no en el texto de Windows. Instala una Nerd Font en Windows y selecciónala en el perfil de Ubuntu dentro de Windows Terminal.

---

---

Después de instalar, configura con `rit --setup` y comprueba con `rit --doctor`. El icono Nerd Font se elige en el setup o con `/promptmark`.
