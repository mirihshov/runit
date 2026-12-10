# Instalar Runit en Void Linux


Void usa runit como sistema de arranque. No es el mismo proyecto que Runit. Por eso no tiene `systemctl --user` y las tareas programadas de `/schedule` no se pueden activar. El resto de funciones sí funciona.

Dependencia obligatoria:

```sh
sudo xbps-install -S nodejs
```

Opcionales:

```sh
sudo xbps-install -S bubblewrap poppler-utils fastfetch starship
```

Instalar Runit:

```sh
npm install -g rit-runit
rit --setup
```

`script` viene con `util-linux`, que normalmente ya está instalado. Si `rit --doctor` avisa de que falta, instálalo con `sudo xbps-install -S util-linux`.

---

---

Después de instalar, configura con `rit --setup` y comprueba con `rit --doctor`. El icono Nerd Font se elige en el setup o con `/promptmark`.
