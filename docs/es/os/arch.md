# Instalar Runit en Arch Linux


Dependencia obligatoria:

```sh
sudo pacman -S --needed nodejs npm
```

Opcionales (modo solo lectura aislado, lectura de PDF, resumen con `fastfetch` y prompt `starship`):

```sh
sudo pacman -S --needed bubblewrap poppler fastfetch starship
```

Instalar Runit:

```sh
npm install -g rit-runit
rit --setup
```

Si npm responde «permission denied», instala desde el archivo de la versión con `./install.sh`. El script enlaza `rit` en `~/.local/bin` y no necesita permisos de administrador.

---

---

Después de instalar, configura con `rit --setup` y comprueba con `rit --doctor`. El icono Nerd Font se elige en el setup o con `/promptmark`.
