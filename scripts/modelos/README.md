# Modelos del diseñador de puertas

`muestra-v46.glb` contiene la puerta de oficina V46 de 90 × 210 cm, en caoba con paneles en relieve, vidrio esmerilado, pomo de acero y mirilla. La escena está en metros e incluye sus texturas. Se puede importar en Blender con **Archivo → Importar → glTF 2.0**. Las caras de madera, los cantos, el vidrio y los herrajes se pueden seleccionar por separado.

`herrajes.py` describe las piezas originales de demostración. Con Python estándar genera la biblioteca que carga Three.js al abrir la vista 3D. Desde la raíz del proyecto:

```sh
python scripts/modelos/herrajes.py
```

Con Blender instalado, este mismo archivo crea una biblioteca nativa con las escenas de la V46 y de los herrajes:

```sh
blender --background --factory-startup --python scripts/modelos/herrajes.py
```

El resultado se guarda en `scripts/modelos/puertas-valdevez.blend`. El GLB de herrajes se distribuye con la web. La muestra completa y los archivos de autoría quedan fuera de la imagen de producción.
