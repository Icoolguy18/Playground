import torch
from torch import nn


class SmallCNN(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv2d_1 = nn.Conv2d(in_channels=3, out_channels=16, kernel_size=3)
        self.batchnorm2d_1 = nn.BatchNorm2d(num_features=16)
        self.maxpool2d_1 = nn.MaxPool2d(kernel_size=2)
        self.flatten_1 = nn.Flatten()
        self.linear_1 = nn.Linear(in_features=3600, out_features=10)

    def forward(self, input_1):
        conv2d_1 = self.conv2d_1(input_1)
        conv2d_1 = torch.relu(conv2d_1)
        batchnorm2d_1 = self.batchnorm2d_1(conv2d_1)
        maxpool2d_1 = self.maxpool2d_1(batchnorm2d_1)
        flatten_1 = self.flatten_1(maxpool2d_1)
        linear_1 = self.linear_1(flatten_1)
        return linear_1
