# Instalar Runit en Ubuntu


### Ubuntu 24.04 o superior

```sh
sudo apt update
sudo apt install nodejs npm
```

Opcionales:

```sh
sudo apt install bubblewrap poppler-utils util-linux fastfetch
```

### Ubuntu 22.04

El paquete `nodejs` de esta versión es demasiado antiguo. Instala Node 22 con nvm:

```sh
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
```

Después, las dependencias opcionales igual que en 24.04:

```sh
sudo apt update
sudo apt install bubblewrap poppler-utils util-linux fastfetch
```

### Instalar Runit (Ubuntu, cualquier versión)

```sh
npm install -g rit-runit
rit --setup
```

Con nvm activo, `npm install -g` instala en la versión de Node de nvm. `rit` funciona mientras uses esa versión.

---

---

Después de instalar, configura con `rit --setup` y comprueba con `rit --doctor`. El icono Nerd Font se elige en el setup o con `/promptmark`.
