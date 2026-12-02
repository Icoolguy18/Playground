import keras
from keras import layers

input_1 = keras.Input(shape=(32, 32, 3))
conv2d_1 = layers.Conv2D(filters=16, kernel_size=3, activation="relu")(input_1)
batchnorm2d_1 = layers.BatchNormalization()(conv2d_1)
maxpool2d_1 = layers.MaxPooling2D(pool_size=2)(batchnorm2d_1)
flatten_1 = layers.Flatten()(maxpool2d_1)
linear_1 = layers.Dense(units=10)(flatten_1)

model = keras.Model(inputs=input_1, outputs=linear_1, name="SmallCNN")
