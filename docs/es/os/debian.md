# Instalar Runit en Debian


```sh
sudo apt update
sudo apt install nodejs npm
```

Opcionales:

```sh
sudo apt install bubblewrap poppler-utils util-linux fastfetch
```

`fastfetch` puede no estar en los repositorios de Debian 12; es opcional. `util-linux` aporta `script`, que usa `/rec`. `poppler-utils` aporta `pdftotext`, necesario para leer PDF con `/resume`.

Instalar Runit:

```sh
npm install -g rit-runit
rit --setup
```

---

---

Después de instalar, configura con `rit --setup` y comprueba con `rit --doctor`. El icono Nerd Font se elige en el setup o con `/promptmark`.
